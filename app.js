// Frame guard: GitHub Pages cannot send an X-Frame-Options/CSP header, and
// frame-ancestors is spec-ignored in meta CSP — so block clickjacking in JS.
// If framed, blank the page and bust out to the real site.
if (window.top !== window.self) {
  document.documentElement.innerHTML = "";
  try { window.top.location = window.location; } catch { window.location.replace("about:blank"); }
}

// The video database lives in Supabase (table lynxr_videos) behind row-level
// security: signed-in users can read it, anonymous visitors get nothing, and
// no write policies exist so a browser can never modify it. This replaced the
// old encrypted data.enc blob — one login is the whole gate, there is no
// second passphrase and no client-side crypto.

const gate = document.getElementById("gate");
const app = document.getElementById("app");

// Belt-and-suspenders: clear any key bytes a prior build may have persisted.
try { sessionStorage.removeItem("lynxr_k"); sessionStorage.removeItem("lynxr_access"); } catch {}

/* THE CM PORTAL (owner, 2026-10-13; plan ~/.claude/plans/lynxr-cm-portal.md). This same page, signed in as a CM: their
   companies only and the brief builder; no database, no other clients, no suggested videos, no ops. The DATABASE is the
   gate (supabase/cm_portal.sql); CM_MODE only decides what the page offers. Declared up here so nothing reads them
   before they exist. */
let CM_MODE = false;
let CM_CLIENTS = [];        // [{ id, company, niche, ctx, briefs: [], posts: [] }] from cm_clients(): a CM's ONLY client list
let MY_ROLES = null;        // { staff, cm, companies } once my_roles() answered; null = unknown (not installed yet, offline)
let CM_COMPOSE_FOR = null;  // a client id: open its "Create a new brief" composer on the next paint of its page
let CM_MANAGER = false;     // a CM MANAGER (lynxr_cm_managers): CM_MODE too, over EVERY client (plan lynxr-cm-manager.md)
let CL_CREW_READ = null;    // the client whose page last re-read the roster (clientCrewOpened); null = no client page open
let unlocked = false;
function unlock(rows) {
  if (unlocked) return;   // guard: double-unlock would double-bind listeners
  unlocked = true;
  document.getElementById("err").textContent = "";
  gate.style.display = "none";
  app.style.display = "block";
  renderApp(rows);
  startLiveSync();
  revealCreatorSwitch();   // staff only, decided by the database; not awaited
  agBarHide();
}

/* THE HEADER HIDES ON THE WAY DOWN AND COMES BACK ON THE WAY UP (owner, 2026-09-28: "have the top nav bar
   behave the same way the creator side behaves"). The creator side's bar is the one on lynxr.io: site.js's
   scroll block toggles .lp-bar-away on .lp-bar. site.js cannot be loaded here — it binds only to .lp-bar
   and its own header keeps it off both apps — so this is a COPY of that block's rules, kept in step by
   hand the way PLATFORMS is copied between creator.js and app.js: shown within TOP px of the top, a DELTA
   px dead zone against trackpad jitter, at most one read per animation frame, clamped against iOS
   rubber-banding, never under reduced motion, and brought back when keyboard focus lands in it.
   THE CLASS AND THE CSS ARE THE LANDING'S OWN: app.css's "THE BAR SLIDES AWAY AND BACK" block lists
   body.agency #app > header beside .lp-bar, so timing and easing live in one place.
   TWO AGENCY-ONLY ADDITIONS. (1) The page height is re-measured by a ResizeObserver on #app, not only on
   resize: this app re-renders its column on every tab switch, client open and sync, and a height cached
   at load would clamp every later scroll to a page that no longer exists. (2) It will not hide while a
   KEYBOARD focus (:focus-visible) is inside it, so a Page Down from a focused tab cannot leave focus on
   something invisible. A mouse click leaves no :focus-visible, so clicking a tab and scrolling still hides it. */
function agBarHide() {
  const bar = document.querySelector("#app > header");
  if (!bar || bar.dataset.hideWired) return;
  bar.dataset.hideWired = "1";
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const TOP = 8, DELTA = 14;   // site.js's two numbers — change them there too
  let last = 0, ticking = false, hidden = false, maxScroll = 0;
  const setHidden = (v) => {
    if (v && bar.querySelector(":focus-visible")) v = false;
    if (v === hidden) return;
    hidden = v;
    bar.classList.toggle("lp-bar-away", v);   // a class, never a style attribute (CSP)
  };
  const remeasure = () => { maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight); };
  const read = () => {
    ticking = false;
    if (reduced.matches) { setHidden(false); return; }
    const y = Math.min(Math.max(0, window.scrollY), maxScroll);
    if (y <= TOP) { setHidden(false); last = y; return; }
    const d = y - last;
    if (Math.abs(d) < DELTA) return;   // `last` deliberately not moved: a slow drag still accumulates
    setHidden(d > 0);
    last = y;
  };
  const onScroll = () => { if (ticking) return; ticking = true; requestAnimationFrame(read); };
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", () => { remeasure(); onScroll(); }, { passive: true });
  addEventListener("orientationchange", () => { remeasure(); onScroll(); }, { passive: true });
  const app = document.getElementById("app");
  if (app && typeof ResizeObserver === "function") new ResizeObserver(remeasure).observe(app);
  bar.addEventListener("focusin", () => setHidden(false));
  reduced.addEventListener("change", () => { if (reduced.matches) setHidden(false); });
  remeasure();
  read();
}

/** Put the gate's status line into a working state: the four-arm mark at text
 *  size, plus what it is doing. `text` is ours, never server-supplied — every
 *  failure message goes through textContent instead. */
function gateBusy(el, text) {
  el.innerHTML = `<span class="loader inline">${loaderMark()}<span>${escapeHtml(text)}</span></span>`;
}

/* FIELD ERRORS — lynxr's own, in place of the browser's validation bubble
   (owner, 2026-09-12). Same contract as markInvalid()/clearInvalid() in
   creator.js, which carries the full reasoning; this file is a separate bundle,
   so it keeps its own copy of the two small helpers.

   Every <form> here carries `novalidate`: the browser never draws a bubble and
   never blocks submit, and each handler's own check decides. That matters most
   for `type="url"`, which refused `clientsite.com` — the exact example the
   brief form's own error tells you to type — and every scheme-less video link,
   before normalizeClientUrl() could add the https:// it exists to add. The
   `type` attributes stay for the phone keyboard, autofill and the app.css
   selectors that key on them. Styling: the [aria-invalid] block at the end of
   app.css. */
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
/** A link lynxr can ingest — the same two checks every link form below already
    ran, in one place so the submit refusal and the clear-when-fixed agree. */
const ingestibleLink = (raw) => { const u = normalizeClientUrl(raw); return !!(u && platformOf(u)); };
// Loose on purpose, and the same test the creator gate and the old wait list use.
const emailShapeOk = LynxrAuth.emailValid;
let GATE_ERR_TEXT = "";
function gateFieldError(el, text) {
  const err = document.getElementById("err");
  err.textContent = text;
  GATE_ERR_TEXT = text;
  ["email", "pw", "pw2"].forEach((id) => clearInvalid(document.getElementById(id)));
  markInvalid(el, "err");
  el.focus();
  // Retype a password; finish an address — see creator.js gateFieldError().
  if (el.type === "password" && el.value) el.select();
}
// Fixed means fixed: the flag and its sentence go on the edit that satisfies it.
document.getElementById("gate-form").addEventListener("input", () => {
  const emailEl = document.getElementById("email");
  const pw = document.getElementById("pw");
  const pw2 = document.getElementById("pw2");
  const bad = [emailEl, pw, pw2].filter((el) => el.getAttribute("aria-invalid") === "true");
  if (!bad.length) return;
  const ok = (el) => (el === emailEl ? emailShapeOk(el.value.trim())
    : el === pw2 ? el.value === pw.value
    : el.value.length >= (GATE_RESET ? 8 : 1));
  if (bad.every(ok)) {
    bad.forEach(clearInvalid);
    const err = document.getElementById("err");
    if (err.textContent === GATE_ERR_TEXT) err.textContent = "";
  }
});

document.getElementById("gate-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const emailEl = document.getElementById("email");
  const pw = document.getElementById("pw");
  const err = document.getElementById("err");
  const submitBtn = e.target.querySelector('button[type="submit"]');
  if (GATE_RESET) { await saveNewPassword(submitBtn); return; }
  const email = (emailEl?.value || "").trim();
  const password = pw.value;
  if (!email || !password) { gateFieldError(email ? pw : emailEl, "Enter your email and password."); return; }
  if (!emailShapeOk(email)) {
    gateFieldError(emailEl, "Check your email address — it should look like name@example.com.");
    return;
  }
  clearInvalid(emailEl); clearInvalid(pw);

  submitBtn.disabled = true;
  /* The mark, working — same signal as the site read and the script write.
     Pulling the database is the longest wait in this app (thousands of rows
     over one request), and a line of static text there is indistinguishable
     from a request that has already died.

     textContent for the failure paths below, deliberately: those render
     server-supplied text, and innerHTML would make that an injection. */
  gateBusy(err, "Signing in…");
  let signedIn = false;
  try {
    await sbSignIn(email, password);
    signedIn = true;
    await enterSignedIn((text) => gateBusy(err, text));
    pw.value = "";
  } catch (ex) {
    const m = (ex && ex.message) || "";
    // Once sign-in succeeded, the credentials were fine — any later failure is
    // the database load, so don't blame the password.
    err.textContent = signedIn
      ? await loadFailureReason(m)
      : (/Invalid login|invalid_grant|Sign-in failed/i.test(m)
          ? "Wrong email or password."
          : "Could not sign in — check your connection.");
    pw.select();
  } finally {
    submitBtn.disabled = false;
  }
});

/* RESET MODE (2026-09-17: "for the agency side there is no forgot password").
   A password-reset or invite link lands here with a session in the URL
   fragment; sessionFromLink() takes it and calls this. The link already said
   who this is, so the email field goes and the new password is asked twice —
   the same shape as the creator gate's reset mode in creator.js. An invite
   counts too: an invited account has no password yet, and this app signs in
   with nothing else. */
let GATE_RESET = false;
function setResetMode(message) {
  GATE_RESET = true;
  const emailEl = document.getElementById("email");
  const pw = document.getElementById("pw");
  emailEl.hidden = true;
  pw.placeholder = "New password";
  pw.setAttribute("autocomplete", "new-password");
  document.getElementById("pw2-wrap").hidden = false;
  document.getElementById("forgot-wrap").hidden = true;
  document.querySelector('#gate-form button[type="submit"]').textContent = "Save new password";
  document.getElementById("err").textContent = message;
  pw.focus();
}

async function saveNewPassword(submitBtn) {
  const pw = document.getElementById("pw");
  const pw2 = document.getElementById("pw2");
  const err = document.getElementById("err");
  if (pw.value.length < LynxrAuth.passwordMinLength) { gateFieldError(pw, "Use at least 8 characters for your password."); return; }
  if (pw.value !== pw2.value) { gateFieldError(pw2, "Those two passwords don't match — retype the second one."); return; }
  clearInvalid(pw); clearInvalid(pw2);
  submitBtn.disabled = true;
  gateBusy(err, "Saving…");
  let saved = false;
  try {
    // sbFetch carries the session the link established, and refreshes it if
    // the person sat on this screen past the hour.
    await sbFetch("/auth/v1/user", { method: "PUT", body: JSON.stringify({ password: pw.value }) });
    saved = true;
    pw.value = ""; pw2.value = "";
    await enterSignedIn((text) => gateBusy(err, text));
  } catch (ex) {
    const m = (ex && ex.message) || "";
    // Saved but the load failed: the password is set, so say what the load
    // says (a creator account lands here too, and is told so).
    err.textContent = saved
      ? await loadFailureReason(m)
      : /same.*password|different from the old/i.test(m)
        ? "That's the password you already had — pick a different one."
        : "Couldn't save the new password. Ask for a fresh reset link and try again.";
  } finally {
    submitBtn.disabled = false;
  }
}

/* Forgot password. The same request the creator gate makes. Supabase answers
   200 whether or not the address has an account, so the wording must not
   claim a mail was sent. The link comes back to this page when this URL is an
   allowed redirect in Supabase (Authentication → URL Configuration); when it
   isn't, Supabase uses the Site URL instead and the creator app's own reset
   form sets the password — one account, so both apps accept it either way. */
const MAILER_FAILURE = /error sending .*e-?mail|email_send|smtp/i;
document.getElementById("gate-forgot").addEventListener("click", async () => {
  const err = document.getElementById("err");
  const btn = document.getElementById("gate-forgot");
  const emailEl = document.getElementById("email");
  const email = (emailEl.value || "").trim();
  if (!email) { gateFieldError(emailEl, "Enter your email first, then tap Forgot your password."); return; }
  if (!emailShapeOk(email)) {
    gateFieldError(emailEl, "Check your email address — it should look like name@example.com.");
    return;
  }
  clearInvalid(emailEl);
  btn.disabled = true; btn.setAttribute("aria-busy", "true");
  err.textContent = "Sending…";
  try {
    err.textContent = await LynxrAuth.requestPasswordReset({
      origin: SB_URL, key: SB_KEY, email,
      redirectTo: location.origin + location.pathname, request: fetch,
    });
  } catch (ex) {
    err.textContent = ex.message;
  } finally {
    btn.disabled = false; btn.removeAttribute("aria-busy");
  }
});

/** Why the database wouldn't load for an account that just signed in fine.
    Since agency tables went staff-only, the commonest cause is a creator
    account reaching the wrong app: RLS filters every row, so the read comes
    back empty and looks identical to "the pipeline never ran". Ask the
    database which it is rather than guessing — is_staff() is the same check
    the policies use, and it costs one request on the failure path only. */
async function loadFailureReason(m) {
  if (m.includes("videos")) {
    try {
      const staff = await sbFetch("/rest/v1/rpc/is_staff", { method: "POST", body: "{}" });
      if (staff === false) {
        // A CM whose my_roles() call failed on the way in (a network blip) lands here: don't call them a creator.
        const r = await myRoles();
        if (r?.cm || r?.manager) return "Couldn't open your clients — check your connection and reload.";
        return "That's a creator account — it has no agency access. Ask us for the creator link instead.";
      }
    } catch { /* pre-staff-gate database, or offline: fall through */ }
    return "Signed in, but the database is empty — run pipeline/export_supabase.py.";
  }
  return "Signed in, but couldn't load the database — check your connection.";
}

/* STAFF-ONLY LINK TO THE CREATOR APP (2026-09-14). Mirror of
   revealAgencySwitch() in creator.js, which carries the full reasoning:
   is_staff() decides, RLS is the gate, the link is a convenience, and the two
   apps keep SEPARATE sessions (lynxr_sb_session here, lynxr_creator_session
   there). Never copy a session between them: refresh tokens are single-use,
   and a second use ends the session in both apps.
   Targets / since /creatorsonly/ was retired (2026-09-15): the home page hosts
   the creator app, and a signed-in creator goes straight into it. */
async function revealCreatorSwitch() {
  if (document.getElementById("to-creator")) return;
  // Staff AND CMs get the link back to the creator app. MY_ROLES is known after enterSignedIn(); ask is_staff()
  // only when it is not (my_roles() not installed yet).
  let staff = !!(MY_ROLES && (MY_ROLES.staff || MY_ROLES.cm || MY_ROLES.manager));
  if (!MY_ROLES) {
    try {
      staff = (await sbFetch("/rest/v1/rpc/is_staff", { method: "POST", body: "{}" })) === true;
    } catch { return; }
  }
  const signout = document.getElementById("signout");
  if (!staff || !signout || document.getElementById("to-creator")) return;
  const a = document.createElement("a");
  a.className = "ghost";
  a.id = "to-creator";
  a.href = "/";
  a.textContent = "Creator app";
  signout.parentNode.insertBefore(a, signout);
}

/** { staff, cm, manager, companies } from my_roles() (supabase/cm_portal.sql), or null when it is not installed or the call
    failed. Never throws. */
async function myRoles() {
  try {
    const r = await sbFetch("/rest/v1/rpc/my_roles", { method: "POST", body: "{}" });
    return r && typeof r === "object"
      ? { staff: r.staff === true, cm: r.cm === true, manager: r.manager === true, companies: Number(r.companies) || 0 } : null;
  } catch { return null; }
}

/* WHO IS SIGNING IN. The one path after any sign-in (the form, a reset/invite link, a stored session). Staff, and
   EVERYONE while my_roles() is not installed, take the agency path exactly as before. A CM or a CM manager who is not
   staff gets the portal (cmBoot), which never reads lynxr_videos or lynxr_clients. So that a CM's browser never even
   asks for the video database, the roles call goes FIRST; only a browser whose last agency sign-in was staff
   (AG_ROLE_KEY, a speed hint, never a permission) starts the big video read alongside it, so staff wait no longer than
   before. `onStage(text)` is the gate's busy line (the form and the reset path pass one; a stored session runs
   silently). Throws what the old path threw, so every caller's catch still says the same things. */
const AG_ROLE_KEY = "lynxr_agency_role";   // "staff" | "cm" | "manager" (plan lynxr-cm-manager.md, D14)
async function enterSignedIn(onStage) {
  let hint = "";
  try { hint = localStorage.getItem(AG_ROLE_KEY) || ""; } catch { /* private window */ }
  const readVideos = () => sbFetchVideos().then((rows) => ({ rows }), (ex) => ({ ex }));
  const early = hint === "staff" ? readVideos() : null;
  MY_ROLES = await myRoles();
  const portal = !!MY_ROLES && !MY_ROLES.staff && (MY_ROLES.cm || MY_ROLES.manager);
  try { localStorage.setItem(AG_ROLE_KEY, portal ? (MY_ROLES.manager ? "manager" : "cm") : "staff"); } catch { /* private window */ }
  if (portal) {
    onStage?.("Opening your clients…");
    await cmBoot();
    return;
  }
  onStage?.("Loading database…");
  const got = await (early || readVideos());
  if (got.ex) throw got.ex;
  try { await syncClients(); } catch { SYNC_OK = false; }
  unlock(got.rows);
  updateSyncBadge();
}

/** A CM's companies, from cm_clients(): the brand fields only (never the legacy briefs, posts or agency numbers
    stored in the same lynxr_clients row). Shaped like a client record so every brief-builder function takes it. */
async function cmFetchClients() {
  // A manager gets EVERY live client (mgr_clients(), supabase/cm_manager.sql); a CM only theirs. Same brand fields either way.
  const rows = await sbFetch(CM_MANAGER ? "/rest/v1/rpc/mgr_clients" : "/rest/v1/rpc/cm_clients", { method: "POST", body: "{}" });
  return (Array.isArray(rows) ? rows : []).filter((c) => c && c.id).map((c) => ({
    id: String(c.id), company: String(c.company || "Client"), niche: String(c.niche || ""),
    ctx: c.ctx && typeof c.ctx === "object" ? c.ctx : {}, briefs: [], posts: [],
  }));
}

/** Into the CM portal. A failed company read stays on the gate with a sentence (and does not throw: the caller's catch
    would blame the database). */
async function cmBoot() {
  CM_MANAGER = !!MY_ROLES?.manager;   // before the read: cmFetchClients asks mgr_clients() for a manager
  let list;
  try { list = await cmFetchClients(); }
  catch {
    CM_MANAGER = false;
    document.getElementById("err").textContent = "Signed in, but couldn't load your clients — check your connection and reload.";
    return;
  }
  CM_MODE = true;
  CM_CLIENTS = list;
  SYNC_OK = true;
  document.body.classList.add("cm");
  if (CM_MANAGER) document.body.classList.add("cm-manager");
  document.title = CM_MANAGER ? "lynxr — manager" : "lynxr — CM";
  cmStripAgencyChrome();
  unlockCm();
}

/** The agency app with everything a CM or manager must not reach taken OUT of the page, not hidden: the Database,
    Showcase and Ops tabs and their panels, the footer's Sections links and its corpus count. What stays is the staff
    tab bar cut to two tabs, Clients (#tab-briefs) and Creators (#tab-roster) (owner, 2026-10-30: "they only need
    clients, creators at the top nav"); unlockCm binds them. The sticky #cm-banner sits above both tabs' panels. */
function cmStripAgencyChrome() {
  for (const id of ["tab-database", "tab-showcase", "tab-feedback", "tab-ops", "panel-database", "panel-showcase", "panel-feedback", "panel-ops"]) {
    document.getElementById(id)?.remove();
  }
  TABS.splice(0, TABS.length, ["tab-briefs", "panel-briefs"], ["tab-roster", "panel-roster"]);
  document.querySelector("#site-footer .foot-link[data-tab]")?.closest(".foot-col")?.remove();
  document.getElementById("foot-count")?.closest("p")?.remove();
  if (!document.getElementById("cm-banner")) {
    const p = document.createElement("p");
    p.id = "cm-banner";
    p.className = "note cm-banner";
    p.setAttribute("role", "status");
    p.setAttribute("aria-live", "polite");
    p.hidden = true;
    document.querySelector("#app main")?.prepend(p);
  }
}

/** unlock()'s CM twin: no database charts, no client sync, no keyboard brief flipper. */
function unlockCm() {
  if (unlocked) return;
  unlocked = true;
  document.getElementById("err").textContent = "";
  gate.style.display = "none";
  app.style.display = "block";
  initTabs();               // Clients and Creators: cmStripAgencyChrome cut TABS to those two
  activateTab("tab-briefs");
  updateSyncBadge();
  renderBriefs();
  cmStartRefresh();
  revealCreatorSwitch();   // "Creator app": MY_ROLES already says CM or manager, so no extra request
  agBarHide();
}

/** The sticky line above the CM's page. Stays until the page reloads: it explains why a save is refused. */
function cmBanner(text) {
  const el = document.getElementById("cm-banner");
  if (!el) return;
  el.textContent = text;
  el.hidden = false;
}

/** Re-read the CM's companies (staff may add or remove one at any time). The list is changed IN PLACE (loadClients()
    hands this array out). Never repaints over typing: cbEditorBusy/cbUnsavedWork are the same guards the staff
    live sync uses. */
async function cmRefreshTick() {
  if (!CM_MODE || !SB_TOKEN || document.hidden) return;
  // The role first: staff can take it away (or make a CM a manager) while this page is open. The database already
  // refuses every write the moment a role goes; this only says so, and never repaints over anything typed.
  const roles = await myRoles();
  if (roles && CM_MANAGER && !roles.manager) {
    cmBanner("Your manager access was turned off, so changes here can't be saved any more. Reload the page.");
    return;
  }
  if (roles && !CM_MANAGER && !roles.cm && !roles.manager) {
    cmBanner("Your CM access was turned off, so changes here can't be saved any more. Reload the page.");
    return;
  }
  if (roles && !CM_MANAGER && roles.manager) cmBanner("You're a manager now. Reload the page to see every client.");
  let fresh;
  try { fresh = await cmFetchClients(); }
  catch { SYNC_OK = false; updateSyncBadge(); return; }
  SYNC_OK = true;
  updateSyncBadge();
  const sig = (l) => JSON.stringify(l.map((c) => [c.id, c.company, c.niche, c.ctx]));
  if (sig(fresh) === sig(CM_CLIENTS)) return;
  const openId = CLIENT_VIEW?.id;
  const lost = openId && !fresh.some((c) => c.id === openId) ? CM_CLIENTS.find((c) => c.id === openId) : null;
  CM_CLIENTS.splice(0, CM_CLIENTS.length, ...fresh);
  if (lost) {
    cmBanner(CM_MANAGER
      ? `${lost.company} isn't a client any more, so changes to its briefs can't be saved. Copy anything you still need.`
      : `You were taken off ${lost.company}, so changes to its briefs can't be saved any more. Copy anything you still need.`);
  }
  if (cbEditorBusy() || cbUnsavedWork()) return;
  renderBriefs();
  // a CM's companies moved: re-read, so the invite's choices and the open client page's creators follow
  if (!CM_MANAGER && (document.getElementById("cm-crew") || document.getElementById("cl-crew"))) rostLoad();
}
let CM_REFRESH_STARTED = false;
function cmStartRefresh() {
  if (CM_REFRESH_STARTED) return;
  CM_REFRESH_STARTED = true;
  setInterval(cmRefreshTick, 90000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) cmRefreshTick(); });
}

// Returning session: refresh the token and go straight in, no retyping.
// Invoked at the very end of this file — it reads SB_SESSION_KEY and the other
// Supabase consts, which are declared far below, so it must not run until they
// are initialized (this is a classic top-to-bottom script).
async function resumeSession() {
  const sess = sbLoadSession();
  if (!sess?.refresh_token) return;
  try {
    await sbRefresh(sess.refresh_token);
  } catch {
    sbClearSession();   // stale or revoked — fall back to the login form
    return;
  }
  // The token is good; a data-load hiccup here is transient, so keep the
  // session (the gate stays up and a reload retries) rather than forcing a
  // re-login on every blip.
  try {
    await enterSignedIn();
  } catch (ex) {
    document.getElementById("err").textContent =
      await loadFailureReason((ex && ex.message) || "")
        .catch(() => "Couldn't load the database — reload to retry.");
  }
}

const toggleBtn = document.getElementById("toggle-pw");
toggleBtn.addEventListener("click", () => {
  const pw = document.getElementById("pw");
  const showing = pw.type === "text";
  pw.type = showing ? "password" : "text";
  toggleBtn.setAttribute("aria-pressed", String(!showing));
  const label = showing ? "Show password" : "Hide password";
  toggleBtn.setAttribute("aria-label", label);
  toggleBtn.setAttribute("title", label);
  pw.focus();
});

document.getElementById("signout").addEventListener("click", () => {
  sbClearSession();
  SB_TOKEN = null;
  location.reload();
});

// AGENCY GLASS PASS (2026-09-15): the header wordmark is a clickable "home" control —
// the same landing point as the breadcrumb's own "Clients" link (bv-clients/cv-clients/
// cl-back), reachable from any tab.
document.getElementById("home-mark").addEventListener("click", () => {
  activateTab("tab-briefs");
  CLIENT_VIEW = null; BRIEF_VIEW = null; CAMPAIGN_VIEW = null; CLIENT_ADD = false;
  renderBriefs();
});

// ---------- Helpers ----------
const fmt = (n) => Number(n).toLocaleString();
function compact(n) {
  n = Number(n) || 0;
  if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, "") + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
  return String(n);
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
// Only http(s) links are allowed through — scraped rows are attacker-influenced,
// so a javascript: or data: URL must never reach an href.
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
/** A decorative lynxr leading an empty or failed panel (AGENCY GLASS PASS,
 *  2026-09-15): idle = nothing here yet, confused = we could not read it.
 *  aria-hidden like every avatar; the words beside it say what happened. */
function emptyMark(mood = "idle") {
  return typeof lynxrAvatar === "function" ? lynxrAvatar(mood, "empty-mark") : "";
}
const views = (r) => Number(r.views) || 0;
function median(nums) {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function countBy(rows, key) {
  const m = new Map();
  for (const r of rows) {
    const v = (r[key] || "").trim() || "(untagged)";
    m.set(v, (m.get(v) || 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

/* SATURATION — which formats are crowded, and which still have room.
 *
 * The premise of the agency is being early: a format is worth using while it
 * still beats the feed and before every other UGC shop is running it. That
 * needs two numbers per format, and neither is enough alone.
 *
 *   SATURATION  what share of the database uses this format. Crowded formats
 *               are ones the algorithm — and our competitors — have seen a lot
 *               of already.
 *   REACH       the MEDIAN views of videos using it. Median, not mean: one
 *               50-million-view outlier would otherwise promote a dead format.
 *
 * Why not the views-per-follower index alone, which looks like the smarter
 * metric? MEASURED on the live database: Skit scores 17.65 on index — third
 * best — on a median of 3,216 views. That is small accounts doing well for
 * their size, which is a real thing but not a reach opportunity. Index rewards
 * being small; this view is for finding formats that travel.
 *
 * HONEST LIMIT, and it is why the label says "of our database" rather than
 * "of the algorithm": saturation here is measured over what we scraped, and
 * what we scraped is a choice. A format nobody collects looks unsaturated
 * because it is unobserved. Treat it as a strong hint, not a fact.
 */
function renderSaturation(rows) {
  const host = document.getElementById("saturation");
  if (!host) return;
  const list = formatSaturation(rows);
  if (!list.length) { host.innerHTML = `<p class="note">Not enough tagged videos yet.</p>`; return; }

  host.innerHTML = list.map((o) => {
    const pct = o.share * 100;
    // Three bands, named rather than numbered — "31% of the database" is the
    // fact, "crowded" is the decision it implies.
    const band = pct >= 15 ? "hot" : pct >= 5 ? "warm" : "open";
    const word = band === "hot" ? "crowded" : band === "warm" ? "filling up" : "room to run";
    return `
      <div class="sat-row drill" data-val="${escapeHtml(o.name)}" role="button" tabindex="0"
           title="Show these videos in the database">
        <div class="sat-head">
          <span class="sat-name">${escapeHtml(o.name)}</span>
          <span class="sat-reach">${fmt(Math.round(o.reach))} median views</span>
        </div>
        <div class="sat-meter" aria-hidden="true"><i class="sat-fill sat-${band}"></i></div>
        <div class="sat-foot">
          <span class="sat-word sat-${band}-t">${word}</span>
          <span class="sat-share">${pct.toFixed(pct >= 10 ? 0 : 1)}% of our database · ${fmt(o.n)} videos</span>
        </div>
      </div>`;
  }).join("");

  // Widths via CSSOM — style="" attributes are dropped by the strict CSP, which
  // is exactly how the bar charts once shipped as invisible.
  // Scaled against a 35% ceiling rather than 100%: the most crowded format in
  // the database sits at ~31%, so a bar drawn against 100% would leave every
  // format looking equally empty and the meter would say nothing.
  const CEILING = 0.35;
  host.querySelectorAll(".sat-row").forEach((row, i) => {
    row.querySelector(".sat-fill").style.width =
      `${Math.min(100, (list[i].share / CEILING) * 100).toFixed(1)}%`;
  });

  // Clicking a format filters the table to it, same as the bar charts do.
  host.querySelectorAll(".sat-row").forEach((row) => {
    const go = () => {
      const sel = document.getElementById("f-format");
      if (sel) { sel.value = row.dataset.val; sel.dispatchEvent(new Event("change")); }
      document.getElementById("table-anchor")?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    row.addEventListener("click", go);
    row.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
  });
}

function formatSaturation(rows) {
  const num = (x) => { const n = Number(String(x ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : 0; };
  const by = new Map();
  for (const r of rows) {
    const f = (r.format_type || "").trim();
    if (!f) continue;
    if (!by.has(f)) by.set(f, []);
    by.get(f).push(num(r.views));
  }
  const total = [...by.values()].reduce((a, v) => a + v.length, 0) || 1;
  const out = [];
  for (const [name, views] of by) {
    // Under ~20 videos a median is noise, and this view drives real decisions.
    if (views.length < 20) continue;
    out.push({ name, n: views.length, share: views.length / total, reach: median(views) });
  }
  // Rank by room-to-run: best reach among the least crowded. Normalising both
  // to the observed range keeps one axis from dominating on units alone.
  const maxReach = Math.max(...out.map((o) => o.reach), 1);
  const maxShare = Math.max(...out.map((o) => o.share), 0.0001);
  for (const o of out) o.score = (o.reach / maxReach) * (1 - o.share / maxShare);
  return out.sort((a, b) => b.score - a.score);
}

/* `pct: false` drops the share column. The creator-sources panel uses it: at 19
   rows "53%" is one video's worth of movement per 5.3 points, and a percentage
   invites a confidence the sample cannot support. The scraped corpus keeps its
   percentages — 9,016 rows can carry them. */
function renderBars(hostId, pairs, limit = 8, drillSelectId = null, { pct = true, format = null } = {}) {
  const host = document.getElementById(hostId);
  const shown = pairs.slice(0, limit);
  // The TALLEST bar, not the first one. Every caller before the Ops tab passes
  // pairs sorted descending (countBy, and the audio majors sort), so shown[0][1]
  // WAS the max and this is a no-op for all of them — but a chronological series
  // is not sorted, and under the old line every day taller than day one rendered
  // over 100% and was clipped flat by .bar-track's overflow, so several days all
  // looked identical. It also removes a latent NaN: an all-zero first entry made
  // count/0 NaN, Math.max(NaN, 1) is NaN, and the width came out "NaN%" — which
  // paints nothing at all.
  const max = shown.reduce((m, [, n]) => Math.max(m, n), 0) || 1;
  const total = pairs.reduce((a, [, n]) => a + n, 0) || 1;
  host.innerHTML = shown.map(([label, count]) => `
    <div class="bar-row${drillSelectId && !label.startsWith("(") ? " drill" : ""}" data-val="${escapeHtml(label)}"
         ${drillSelectId ? `role="button" tabindex="0" title="Show these videos in the database"` : ""}>
      <div class="bar-track">
        <div class="bar-fill"></div>
        <div class="bar-label">${escapeHtml(label)}</div>
      </div>
      <div class="bar-count"><span class="bar-n">${escapeHtml(format ? format(count) : fmt(count))}</span>${pct
        ? ` <span class="bar-pct">${(count / total * 100).toFixed(count / total >= 0.1 ? 0 : 1)}%</span>`
        : ""}</div>
    </div>`).join("");
  // Widths via CSSOM, not style="" attributes — the strict CSP (style-src 'self',
  // no 'unsafe-inline') silently discards inline style attributes, which shipped
  // as invisible bars. el.style assignment is allowed under CSP.
  // Force the width:0 state to be styled, then set targets a tick later so the
  // transition animates the draw-in. setTimeout (not rAF): rAF never fires in
  // hidden tabs, which would leave the bars empty until something else painted.
  void host.offsetWidth;
  setTimeout(() => {
    [...host.querySelectorAll(".bar-fill")].forEach((el, i) => {
      el.style.transitionDelay = (i * 45) + "ms";
      el.style.width = Math.max((shown[i][1] / max) * 100, 1).toFixed(2) + "%";
    });
    // Counts climb with their bars, on the same stagger.
    [...host.querySelectorAll(".bar-n")].forEach((el, i) =>
      setTimeout(() => animateCount(el, shown[i][1], format || ((v) => fmt(Math.round(v))), 650), i * 45));
  }, 30);
  // Overview shows the split; clicking a bar drills into those exact videos.
  if (drillSelectId) {
    host.querySelectorAll(".bar-row.drill").forEach((rowEl) => {
      const go = () => {
        document.getElementById("reset").click();
        document.getElementById(drillSelectId).value = rowEl.dataset.val;
        applyFilters();
        document.getElementById("table-anchor").scrollIntoView({ behavior: "smooth", block: "start" });
      };
      rowEl.addEventListener("click", go);
      rowEl.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    });
  }
}

/** Count a number element up from 0 to its real value. The formatter runs on
    every frame so "10.2B" counts through "3.1B", "7.8B", … not raw digits.
    Ends on the exact formatted target even in hidden tabs (rAF stalls there). */
function animateCount(el, target, format, dur = 900) {
  const done = () => { el.textContent = format(target); };
  if (!isFinite(target) || matchMedia("(prefers-reduced-motion: reduce)").matches) return done();
  // Timer-driven, not rAF: rAF is starved in embedded/background contexts and
  // the counter would snap straight to the end. ~33fps is plenty for digits.
  const t0 = performance.now();
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const timer = setInterval(() => {
    const p = Math.min(1, (performance.now() - t0) / dur);
    el.textContent = format(target * ease(p));
    if (p >= 1) { clearInterval(timer); done(); }
  }, 30);
}

function renderStats(rows) {
  const totalViews = rows.reduce((a, r) => a + views(r), 0);
  const ers = rows.map((r) => parseFloat(r.engagement_rate)).filter((n) => !isNaN(n));
  const avgEr = ers.length ? ers.reduce((a, b) => a + b, 0) / ers.length : null;
  const creators = new Set(rows.map((r) => r.creator).filter(Boolean)).size;
  const cards = [
    ["Videos", rows.length, (v) => fmt(Math.round(v)), ""],
    ["Total views", totalViews, compact, fmt(totalViews)],
    ["Avg engagement", avgEr, avgEr === null ? () => "—" : (v) => v.toFixed(2) + "%", `${fmt(ers.length)} with data`],
    ["Creators", creators, (v) => fmt(Math.round(v)), ""],
  ];
  document.getElementById("stats").innerHTML = cards.map(([label, , , sub]) => `
    <div class="stat"><div class="label">${label}</div><div class="value"></div>
      ${sub ? `<div class="sub">${escapeHtml(sub)}</div>` : ""}</div>`).join("");
  document.querySelectorAll("#stats .value").forEach((el, i) =>
    animateCount(el, cards[i][1] ?? NaN, cards[i][2]));
}

// ---------- Tabs ----------
const TABS = [
  ["tab-database", "panel-database"],
  ["tab-briefs", "panel-briefs"],
  ["tab-roster", "panel-roster"],
  ["tab-showcase", "panel-showcase"],
  ["tab-feedback", "panel-feedback"],
  ["tab-ops", "panel-ops"],
];
function activateTab(tabId) {
  agFlushAll();                                    // AUTOSAVE: a tab change saves what was typed
  // The New Client tab (tab-brief) was retired 2026-09-28. Any caller still naming it, or any id that is
  // not a tab, lands on Clients rather than hiding every panel.
  if (!TABS.some(([t]) => t === tabId)) tabId = "tab-briefs";
  for (const [t, p] of TABS) {
    const on = t === tabId;
    document.getElementById(t).setAttribute("aria-selected", String(on));
    document.getElementById(p).hidden = !on;
  }
  window.scrollTo({ top: 0 });
  // Lazy, and refreshed on re-entry when what we hold is over a minute old —
  // an alarm board showing five-minute-old state is worse than one that says
  // it is loading. NOT a setInterval: this is a look-when-I-want surface, and a
  // background poller in a tab left open all day is a database bill for nobody.
  if (tabId === "tab-ops") ensureOps();
  if (tabId === "tab-roster") {
    if (!document.querySelector("#roster-host > *")) renderRoster();   // first visit: the loader at once, not a blank panel
    rostLoad();
    if (!CM_MODE || CM_MANAGER) cmsLoad();   // staff and managers manage CMs; a CM's Creators tab has no CMs section
    if (!CM_MODE) wlCardLoad();              // the waitlist card: staff only, never a CM or a manager (plan waitlist-referral-queue)
  }
  if (tabId === "tab-showcase") scLoad();
  if (tabId === "tab-feedback") fbLoad();
}
function initTabs() {
  for (const [tabId] of TABS) {
    document.getElementById(tabId).addEventListener("click", () => activateTab(tabId));
  }
}

// ---------- Full browsable database ----------
const PAGE_SIZE = 50;
const COLS = [
  { key: "creator", label: "Creator" },
  { key: "platform", label: "Platform" },
  { key: "title", label: "Title", cls: "title" },
  { key: "views", label: "Views", num: true },
  { key: "likes", label: "Likes", num: true },
  { key: "comments", label: "Comments", num: true },
  { key: "engagement_rate", label: "ER", num: true, pct: true },
  { key: "format_type", label: "Format" },
  { key: "hook_pattern", label: "Hook" },
  { key: "niche_category", label: "Niche" },
  { key: "target_audience", label: "Audience" },
  { key: "length_bucket", label: "Length" },
  { key: "cta_type", label: "CTA" },
  { key: "visual_hook", label: "Visual hook" },
  { key: "audio_trend", label: "Audio" },
  { key: "hook_delivery", label: "Delivery" },
  { key: "creator_followers", label: "Followers", num: true },
  { key: "saves", label: "Saves", num: true },
  { key: "save_ratio", label: "Save %", num: true, ratioPct: true },
  { key: "reach_confidence_tier", label: "Tier" },
  { key: "data_source", label: "Source" },
];
const FILTERS = [
  { id: "f-source", key: "data_source", label: "All sources" },
  { id: "f-platform", key: "platform", label: "All platforms" },
  { id: "f-format", key: "format_type", label: "All formats" },
  { id: "f-hook", key: "hook_pattern", label: "All hooks" },
  { id: "f-niche", key: "niche_category", label: "All niches" },
  { id: "f-length", key: "length_bucket", label: "All lengths" },
  { id: "f-cta", key: "cta_type", label: "All CTAs" },
  { id: "f-visual", key: "visual_hook", label: "All visual hooks" },
  { id: "f-audio", key: "audio_trend", label: "All audio" },
  { id: "f-tier", key: "reach_confidence_tier", label: "All tiers" },
];

let ALL = [];
let URL_INDEX = new Map();   // url -> row, for brief items that predate full ingestion
let view = [];
let page = 0;
let sortKey = "views";
let sortDir = -1;

function numOf(r, k) { const v = parseFloat(r[k]); return isNaN(v) ? -1 : v; }

/* ---------- Creator sources: the leading half of the database ----------
 *
 * lynxr_sources is one row per video a CREATOR PASTED IN. That is a different
 * kind of evidence from the scraped corpus: somebody who makes videos for a
 * living looked at it and judged it worth remaking, BEFORE the view count
 * proved anything. lynxr_videos can only ever tell you what already worked,
 * which is why every other UGC shop can find the same rows.
 *
 * `tag_count` is the meter. One row per canonical URL, bumped rather than
 * duplicated when a second creator pastes the same video — so tag_count > 1 is
 * two people independently arriving at the same format inside a few days.
 *
 * FOUR THINGS TO KNOW BEFORE CHANGING ANYTHING HERE:
 *
 * 1. THE TABLE IS INVISIBLE WITHOUT AN RLS POLICY. It shipped with none at all
 *    — service-role only, deliberately (creator_tables.sql). The pipeline writes
 *    it with the service key, which bypasses RLS, so nothing ever looked broken;
 *    a signed-in staff browser just got `[]` back. supabase/sources_staff_read.sql
 *    adds the is_staff() select policy. An empty list here is far more likely to
 *    be an unapplied policy than an empty table, which is why the empty state
 *    says so instead of "no results".
 * 2. METRICS ARE NULLABLE AND THAT IS LOAD-BEARING. `views` is NULL when it was
 *    never fetched and 0 when the video genuinely has none. Folding them
 *    together would bury every un-backfilled row at the bottom of a views sort
 *    and read as "these all flopped". Test `== null`, never truthiness.
 * 3. NO OPPORTUNITY SCORE LIVES HERE. The 1-10 score needs REACH — a type's
 *    median views against its niche+platform scope — over pockets of >=12. This
 *    table has neither the volume nor (until backfilled) the views. Client
 *    suggestions therefore still run on the scraped corpus; that is deliberate,
 *    not an oversight.
 * 4. COVERS COME FREE. process_adaptations.py published a frame for every one of
 *    these under sha1(canonUrl(url))[:20] in `lynxr-covers` — the same key
 *    fillHostedCovers() already derives in the browser. Nothing extra is stored
 *    on the row.
 */
let SOURCES = [];            // what staff see: SOURCES_RAW with SOURCE_EDITS laid over it (srcRebuild)
let SOURCES_RAW = [];        // the rows exactly as lynxr_sources returned them
let SOURCE_EDITS = {};       // canonUrl -> staff correction, the SOURCE_EDITS_ROW_ID row as last read
const SRC_OPEN = new Set();  // canonUrls of opened tiles, so a redraw keeps them open
let SOURCES_STATE = "idle";   // idle | loading | ready | error
const SRC_FILTERS = [
  { id: "src-f-platform", key: "platform", label: "All platforms" },
  { id: "src-f-format", key: "format_type", label: "All formats" },
  { id: "src-f-niche", key: "niche_category", label: "All niches" },
];

/** Flatten the jsonb `tags` blob onto the row so countBy/filters — which are
    written against flat keys like format_type — work unchanged on both tables. */
function srcRow(r) {
  const t = r.tags || {};
  return {
    ...r,
    format_type: t.format_type || "",
    hook_pattern: t.hook_pattern || "",
    niche_category: t.niche_category || "",
    target_audience: t.target_audience || "",
    visual_hook: t.visual_hook || "",
    canon: canonUrl(r.url || ""),
  };
}

/** A fetched row with its staff correction laid over it (see SOURCE_EDITS_ROW_ID), flattened by
    srcRow like any other. Corrected beats replace the list, each over the pipeline beat at its
    index so fields a tile never shows are kept. `_edit` marks a corrected row. */
function srcApplyEdit(raw) {
  const e = SOURCE_EDITS[canonUrl(raw.url || "")];
  if (!e) return srcRow(raw);
  const f = raw.format || {}, fe = e.format || {};
  const format = { ...f };
  if (fe.name != null) format.name = fe.name;
  if (fe.why_it_works != null) format.why_it_works = fe.why_it_works;
  if (Array.isArray(fe.beats)) format.beats = fe.beats.map((b, i) => ({ ...((f.beats || [])[i] || {}), ...b }));
  return {
    ...srcRow({
      ...raw,
      title: e.title ?? raw.title,
      creator: e.creator ?? raw.creator,
      tags: { ...(raw.tags || {}), ...(e.tags || {}) },
      format,
    }),
    _edit: e,
  };
}
function srcRebuild() { SOURCES = SOURCES_RAW.map(srcApplyEdit); }

/** An editable field of a source row, by the path its line carries in data-field. */
const SRC_TAG_KEYS = ["format_type", "hook_pattern", "niche_category", "target_audience", "visual_hook"];
function srcFieldValue(r, path) {
  if (!r) return null;
  if (path === "title" || path === "creator") return String(r[path] ?? "");
  if (path.startsWith("tags.")) return SRC_TAG_KEYS.includes(path.slice(5)) ? String((r.tags || {})[path.slice(5)] ?? "") : null;
  if (path === "format.name" || path === "format.why_it_works") return String((r.format || {})[path.slice(7)] ?? "");
  const m = /^beats\.(\d+)\.(seconds|role)$/.exec(path);
  const b = m && ((r.format || {}).beats || [])[+m[1]];
  return b ? String(b[m[2]] ?? "") : null;
}

/** One field of one video's correction set to `val` against the pipeline row `raw`: kept only if it
    differs from the pipeline, cleaned up when nothing is left (null = delete the entry). */
function srcSetField(entry, raw, path, val) {
  const e = entry || {};
  const same = (a, b) => String(a ?? "") === String(b ?? "");
  const fmt0 = raw.format || {};
  if (path === "title" || path === "creator") {
    if (same(val, raw[path])) delete e[path]; else e[path] = val;
  } else if (path.startsWith("tags.")) {
    const k = path.slice(5);
    const tags = { ...(e.tags || {}) };
    if (same(val, (raw.tags || {})[k])) delete tags[k]; else tags[k] = val;
    if (Object.keys(tags).length) e.tags = tags; else delete e.tags;
  } else {
    const fe = { ...(e.format || {}) };
    if (path === "format.name" || path === "format.why_it_works") {
      const k = path.slice(7);
      if (same(val, fmt0[k])) delete fe[k]; else fe[k] = val;
    } else {
      const [, i, part] = /^beats\.(\d+)\.(seconds|role)$/.exec(path);
      const orig = (fmt0.beats || []).map((b) => ({ seconds: b.seconds ?? null, role: b.role ?? "" }));
      const beats = (fe.beats || orig).map((b) => ({ ...b }));
      if (!beats[+i]) throw new Error("no such beat");
      beats[+i][part] = part === "seconds" ? Number(val) : val;
      if (JSON.stringify(beats) === JSON.stringify(orig)) delete fe.beats; else fe.beats = beats;
    }
    if (Object.keys(fe).length) e.format = fe; else delete e.format;
  }
  if (!["title", "creator", "tags", "format"].some((k) => k in e)) return null;
  e.editedAt = new Date().toISOString();
  if (SB_EMAIL) e.editedBy = SB_EMAIL;
  return e;
}

async function fetchSources() {
  SOURCES_STATE = "loading";
  // Everything except `script` and `shots`: the transcript alone is several KB a
  // row and only the opened card ever needs it. 19 rows today, but the whole
  // point is that this table grows, so it is paged-shaped from the start.
  const sel = "canonical_url,url,platform,first_seen_at,last_seen_at,tag_count,"
    + "tags,format,views,likes,comments,creator,title,metrics_at";
  try {
    // The corrections row is read alongside. If it cannot be read the pipeline's values show,
    // and every save reads it again before writing (pushSourceEdit).
    const [rows, edits] = await Promise.all([
      sbFetch(`/rest/v1/lynxr_sources?select=${sel}&order=tag_count.desc,last_seen_at.desc`),
      sbSourceEdits().catch(() => ({})),
    ]);
    SOURCES_RAW = rows || [];
    SOURCE_EDITS = edits;
    srcRebuild();
    SOURCES_STATE = "ready";
  } catch (e) {
    // A 401/403 here is the policy, not the network. Say which.
    SOURCES_RAW = [];
    SOURCES = [];
    SOURCES_STATE = "error";
  }
  return SOURCES;
}

function srcViews(r) { return r.views == null ? null : Number(r.views) || 0; }

function applySrcFilters() {
  const q = (document.getElementById("src-search")?.value || "").trim().toLowerCase();
  const active = SRC_FILTERS
    .map((f) => [f.key, document.getElementById(f.id)?.value || ""])
    .filter(([, v]) => v);
  return SOURCES.filter((r) => {
    for (const [k, v] of active) if ((r[k] || "") !== v) return false;
    if (!q) return true;
    const hay = [r.title, r.creator, r.format_type, r.hook_pattern, r.niche_category,
                 r.target_audience, (r.format || {}).name, r.url]
      .filter(Boolean).join(" ").toLowerCase();
    return hay.includes(q);
  });
}

function srcStats(rows) {
  const withViews = rows.map(srcViews).filter((v) => v != null);
  const repeats = rows.filter((r) => (r.tag_count || 1) > 1).length;
  const days = rows.length
    ? Math.max(1, Math.round(
        (Date.now() - new Date(rows.reduce((m, r) =>
          r.first_seen_at < m ? r.first_seen_at : m, rows[0].first_seen_at)).getTime())
        / 86400000))
    : 0;
  return [
    ["Videos pasted", rows.length, (v) => fmt(Math.round(v)),
      days ? `over ${days} day${days === 1 ? "" : "s"}` : ""],
    // The headline number this table exists to produce. Zero is a real, honest
    // answer while volume is low — it does NOT mean the meter is broken.
    ["Picked twice+", repeats, (v) => fmt(Math.round(v)),
      repeats ? "a format spreading" : "no repeats yet"],
    ["Formats seen", new Set(rows.map((r) => r.format_type).filter(Boolean)).size,
      (v) => fmt(Math.round(v)), ""],
    // Views are absent until the backfill runs, and "0" would be a lie.
    ["Median views", withViews.length ? median(withViews) : null,
      withViews.length ? compact : () => "—",
      withViews.length ? `${fmt(withViews.length)} of ${fmt(rows.length)} measured`
                       : "not fetched yet"],
  ];
}

function renderSrcStats(rows) {
  const cards = srcStats(rows);
  const host = document.getElementById("src-stats");
  if (!host) return;
  host.innerHTML = cards.map(([label, , , sub]) => `
    <div class="stat"><div class="label">${escapeHtml(label)}</div><div class="value"></div>
      ${sub ? `<div class="sub">${escapeHtml(sub)}</div>` : ""}</div>`).join("");
  host.querySelectorAll(".value").forEach((el, i) =>
    animateCount(el, cards[i][1] ?? NaN, cards[i][2]));
}

/** One pasted video. Collapsed it is a tile in the #src-list grid (owner,
    2026-09-16: "just make the database view a grid"): the cover is the face,
    the views chip, the .src-chips group and the ↗ ride on it, the title and date
    sit under it. Opened it spans the grid and is the old row again, showing the
    extracted FORMAT — the thing worth reading, and the thing the scraped table
    has no equivalent of. .src-chips is display: contents in the open row, and
    .src-plat-tile (the platform beside a pick count) is drawn on the tile only,
    so an opened card reads exactly as the row did. */
function srcCardHtml(r, open = false) {
  const f = r.format || {};
  const v = srcViews(r);
  const picks = r.tag_count || 1;
  const tags = [
    ["format", "format_type"], ["hook", "hook_pattern"], ["niche", "niche_category"],
    ["audience", "target_audience"], ["visual", "visual_hook"],
  ].filter(([, key]) => r[key]);
  /* EDITABLE (owner, 2026-09-16: "make the database tiles editable too", "on mobile too"): every
     text the opened card shows is an in-place line (agTopHtml / agWireInlineEdit), saved as a staff
     correction, never to lynxr_sources (see SOURCE_EDITS_ROW_ID). Views, platform, picks, date and
     URL are measurements and stay as they are.
     THE TITLE IS EDITED IN THE BODY, not in the header. The header is the <summary>: a click on it
     opens and closes the card, and interactive content inside a <summary> is invalid HTML whose
     clicks and keys would still toggle it. So the header (and the closed tile) keep the title as
     plain text that opens the card, and the opened card leads with a labelled title field;
     saving it updates the header in place. */
  const E = { ag: "src", id: r.canon };
  const line = (path, value, opts) => agTopHtml(value ?? "", path, E, opts);

  return `<details class="bp-item src-item" data-canon="${escapeHtml(r.canon)}"${open ? " open" : ""}>
    <summary>
      <span class="bp-caret" aria-hidden="true">▸</span>
      ${bpThumbHtml({ url: r.url, name: r.title || "" })}
      <span class="bp-name">${escapeHtml(r.title || sourceHostLabel(r.url))}</span>
      <span class="src-chips">${picks > 1
        ? `<span class="chip good" title="${picks} creators pasted this video">${picks}× picked</span>
           <span class="chip src-plat-tile">${escapeHtml(platformLabel(r.url))}</span>`
        : `<span class="chip">${escapeHtml(platformLabel(r.url))}</span>`}${
        r._edit ? `<span class="chip src-edited" title="Corrected by staff; the pipeline's version is kept">edited</span>` : ""}</span>
      ${v == null ? `<span class="chip src-views src-nodata" title="Metrics never fetched — run backfill_source_metrics.py">views —</span>`
                  : `<span class="chip src-views">${compact(v)} views</span>`}
      <span class="bp-when">${escapeHtml(agoLabel(r.last_seen_at))}</span>
      ${safeUrl(r.url || "") ? `<a class="bp-open" href="${escapeHtml(safeUrl(r.url))}"
        target="_blank" rel="noopener noreferrer" title="Open the original">↗</a>` : ""}
    </summary>
    <div class="bp-body">
      <div class="src-field"><span class="src-flbl">title</span>${line("title", r.title, { label: "title", afterLabel: true })}</div>
      ${r.creator ? `<p class="bp-hint src-field">${line("creator", r.creator, { label: "creator handle", cls: "ag-at" })}</p>` : ""}
      ${tags.length ? `<div class="src-tags">${tags.map(([k, key]) =>
        `<span class="src-tag"><i>${escapeHtml(k)}</i>${line(`tags.${key}`, r[key], { label: `${k} tag`, afterLabel: true })}</span>`).join("")}</div>` : ""}
      ${f.name ? `<div class="bp-heading">Format</div>
        <p class="src-fname">${line("format.name", f.name, { label: "format name" })}</p>` : ""}
      ${f.why_it_works ? `<p class="bp-hint src-why">${line("format.why_it_works", f.why_it_works, { label: "why it works", multiline: true })}</p>` : ""}
      ${Array.isArray(f.beats) && f.beats.length ? `<ol class="src-beats">${f.beats.map((b, i) =>
        `<li><span class="src-bt">${line(`beats.${i}.seconds`, String(b.seconds ?? ""),
            { label: `beat ${i + 1} seconds`, inputmode: "decimal" })}${b.seconds != null && b.seconds !== "" ? "s" : ""}</span>${
          line(`beats.${i}.role`, b.role || "", { label: `beat ${i + 1} role` })}</li>`).join("")}</ol>` : ""}
      ${!f.name && !(f.beats || []).length
        ? `<p class="bp-hint">No format extracted for this one yet.</p>` : ""}
      ${r._edit ? SRC_REVERT_HTML : ""}
    </div>
  </details>`;
}
/* Throws this video's corrections away, so it is armed like delete (armDelete, no confirm()). */
const SRC_REVERT_HTML = `<div class="bp-actions src-actions"><button type="button" class="ghost src-revert"
  title="Drop the staff corrections and show the pipeline's version">Revert to pipeline</button></div>`;

/** The URL's host, for a row whose title never arrived. Never the full
    permalink — eight near-identical instagram.com/p/… strings identify nothing. */
function sourceHostLabel(u) {
  const h = hostOf(u);
  return h ? `${platformLabel(u)} · ${h}` : "(untitled)";
}

function renderSources() {
  agFlushAll();                                    // AUTOSAVE: a corrected line is saved before the list is redrawn
  const host = document.getElementById("src-list");
  if (!host) return;

  if (SOURCES_STATE === "loading") {
    host.innerHTML = `<p class="bp-hint">Reading creator sources…</p>`;
    return;
  }
  // AN EMPTY LIST IS ALMOST CERTAINLY THE POLICY, NOT AN EMPTY TABLE. The rows
  // exist — the pipeline has been writing them since day one — but RLS returns
  // [] rather than an error to a caller with no select policy, so "no results"
  // would send the next person debugging the query instead of the grant.
  if (SOURCES_STATE === "error" || !SOURCES.length) {
    host.innerHTML = `<div class="empty">
      <p><strong>No creator sources readable.</strong></p>
      <p>The pipeline writes <code>lynxr_sources</code> with the service key, which
         bypasses row-level security — so rows can exist here while the browser still
         reads none. If you expected videos, the staff read policy is probably not
         applied yet: run <code>supabase/sources_staff_read.sql</code> in the Supabase
         SQL editor, then reload.</p></div>`;
    ["src-count", "db-src-pill"].forEach((id) => {
      const el = document.getElementById(id); if (el) el.textContent = "0";
    });
    return;
  }

  const rows = applySrcFilters();
  const count = document.getElementById("src-count");
  if (count) count.textContent = rows.length === SOURCES.length
    ? fmt(rows.length) : `${fmt(rows.length)} of ${fmt(SOURCES.length)}`;

  host.innerHTML = rows.length
    ? rows.map((r) => srcCardHtml(r, SRC_OPEN.has(r.canon))).join("")
    : `<p class="bp-hint">Nothing matches those filters.</p>`;
  host.querySelectorAll("details.src-item").forEach((d) => d.addEventListener("toggle", () => {
    if (d.open) SRC_OPEN.add(d.dataset.canon); else SRC_OPEN.delete(d.dataset.canon);
  }));
  bindSourceEdits(host);

  // Covers resolve exactly as they do for blueprint rows — YouTube off the URL,
  // TikTok via oEmbed, and lynxr-covers for everything the pipeline has framed,
  // which is every row in this table.
  const thumbRows = rows.map((r) => bpThumbRow({ url: r.url }));
  fillTikTokThumbs(thumbRows);
  fillHostedCovers(thumbRows);
  host.querySelectorAll("summary a").forEach((el) =>
    el.addEventListener("click", (e) => e.stopPropagation()));
}

/** Everything around the list that counts tags: the bars, the filter menus, the pill. Redrawn
    after a correction, so a corrected tag is a filter option straight away. A filter already
    chosen stays chosen, even if no row carries that value any more. */
function renderSrcChrome() {
  const noPct = { pct: false };   // see the note on renderBars
  renderBars("src-by-format", countBy(SOURCES, "format_type"), 8, null, noPct);
  renderBars("src-by-hook", countBy(SOURCES, "hook_pattern"), 8, null, noPct);
  renderBars("src-by-niche", countBy(SOURCES, "niche_category"), 8, null, noPct);
  renderBars("src-by-platform", countBy(SOURCES, "platform"), 8, null, noPct);
  const pill = document.getElementById("db-src-pill");
  if (pill) pill.textContent = fmt(SOURCES.length);
  for (const f of SRC_FILTERS) {
    const el = document.getElementById(f.id);
    if (!el) continue;
    const keep = el.value;
    const vals = [...new Set([...SOURCES.map((r) => (r[f.key] || "").trim()), keep].filter(Boolean))].sort();
    el.innerHTML = `<option value="">${escapeHtml(f.label)}</option>`
      + vals.map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join("");
    el.value = keep;
  }
}

function renderSourcesAll() {
  renderSrcStats(SOURCES);
  renderSrcChrome();
  renderSources();
}

/* CORRECTIONS IN PLACE. Every line in an opened tile saves through pushSourceEdit (a fresh read of
   the corrections row, this one field changed, the row written back), then SOURCES is rebuilt so
   search, the filters and the bars read the corrected values. No redraw of the list on a save,
   as with every other in-place line; only a Revert redraws it (opened tiles stay open). */
function bindSourceEdits(host) {
  const rawOf = (canon) => SOURCES_RAW.find((x) => canonUrl(x.url || "") === canon);
  const rowOf = (canon) => SOURCES.find((x) => x.canon === canon);
  const tileOf = (canon) => [...host.querySelectorAll("details.src-item")].find((d) => d.dataset.canon === canon);
  // After a save: the chip, the Revert button and the header title follow the stored state.
  const settle = (canon) => {
    const tile = tileOf(canon), r = rowOf(canon);
    if (!tile || !r) return;
    const name = tile.querySelector("summary > .bp-name");
    if (name) name.textContent = r.title || sourceHostLabel(r.url);
    const chips = tile.querySelector(".src-chips");
    const chip = chips?.querySelector(".src-edited");
    if (r._edit && chips && !chip) chips.insertAdjacentHTML("beforeend",
      `<span class="chip src-edited" title="Corrected by staff; the pipeline's version is kept">edited</span>`);
    if (!r._edit) chip?.remove();
    const body = tile.querySelector(".bp-body");
    const rev = body?.querySelector(".src-actions");
    if (r._edit && body && !rev) { body.insertAdjacentHTML("beforeend", SRC_REVERT_HTML); wireRevert(body.querySelector(".src-revert")); }
    if (!r._edit) rev?.remove();
    const before = new Set(SOURCES.map((x) => x.format_type).filter(Boolean)).size;
    renderSrcChrome();
    if (document.querySelector("#src-stats .stat:nth-child(3) .value")?.textContent !== fmt(before)) renderSrcStats(SOURCES);
  };
  const wireRevert = (btn) => {
    if (!btn) return;
    armDelete(btn, "Revert", async () => {
      const canon = btn.closest("details.src-item")?.dataset.canon;
      if (!canon) return;
      btn.disabled = true;
      try {
        SOURCE_EDITS = await pushSourceEdit(canon, () => null);
      } catch {
        btn.disabled = false;
        agLineMsg(btn, "Couldn't revert. Check the connection and try again.");
        return;
      }
      srcRebuild();
      renderSrcStats(SOURCES);
      renderSrcChrome();
      renderSources();
    });
  };
  host.querySelectorAll(".src-revert").forEach(wireRevert);

  agWireInlineEdit(host, (el) => {
    const canon = el.dataset.agid;
    if (!rawOf(canon)) return null;
    return {
      readTop: (path) => srcFieldValue(rowOf(canon), path),
      check: (path, val) => (/\.seconds$/.test(path) && !/^\d+(\.\d+)?$/.test(val.trim())
        ? "Seconds must be a number, like 12 or 3.5. The “s” is added for you." : ""),
      writeTop: async (path, val) => {
        const raw = rawOf(canon);
        if (!raw) throw new Error("gone");
        SOURCE_EDITS = await pushSourceEdit(canon, (e) => srcSetField(e, raw, path, val));
        srcRebuild();
        return srcFieldValue(rowOf(canon), path);   // seconds come back as the number stored
      },
      failText: () => "Couldn't save that correction yet. lynxr keeps trying.",
      saved: () => settle(canon),
      repaint: () => renderSources(),
    };
  });

  // A tag pill, a beat row or a field row is a bigger target than its words (a phone matters
  // here): a tap anywhere on it edits its value, caret at the end.
  host.querySelectorAll(".src-tag, .src-beats > li, .src-field").forEach((box) => box.addEventListener("click", (e) => {
    if (e.target.closest("[contenteditable], button, a")) return;
    const target = e.target.closest(".src-bt")?.querySelector("[contenteditable]")
      || [...box.querySelectorAll("[contenteditable]")].pop();
    if (!target) return;
    target.focus();
    const sel = getSelection();
    sel.selectAllChildren(target);
    sel.collapseToEnd();
  }));
}

function initSourcesUi() {
  document.getElementById("src-search")?.addEventListener("input", renderSources);
  for (const f of SRC_FILTERS) {
    document.getElementById(f.id)?.addEventListener("change", renderSources);
  }
  document.getElementById("src-reset")?.addEventListener("click", () => {
    const s = document.getElementById("src-search"); if (s) s.value = "";
    for (const f of SRC_FILTERS) {
      const el = document.getElementById(f.id); if (el) el.value = "";
    }
    renderSources();
  });

  // The switch between the two databases. Sources is the default view; the
  // scraped corpus stays one click away and completely unchanged behind it.
  const wire = (btnId, showId, hideId, otherBtnId) =>
    document.getElementById(btnId)?.addEventListener("click", () => {
      document.getElementById(showId).hidden = false;
      document.getElementById(hideId).hidden = true;
      const on = document.getElementById(btnId), off = document.getElementById(otherBtnId);
      on.classList.add("on"); on.setAttribute("aria-pressed", "true");
      off.classList.remove("on"); off.setAttribute("aria-pressed", "false");
    });
  wire("db-mode-sources", "db-sources", "db-archive", "db-mode-archive");
  wire("db-mode-archive", "db-archive", "db-sources", "db-mode-sources");
}

function applyFilters() {
  const q = document.getElementById("search").value.trim().toLowerCase();
  const active = FILTERS.map((f) => [f.key, document.getElementById(f.id).value]);
  for (const f of FILTERS) {
    const sel = document.getElementById(f.id);
    sel.classList.toggle("active", !!sel.value);
  }
  view = ALL.filter((r) => {
    for (const [key, val] of active) if (val && (r[key] || "") !== val) return false;
    if (!q) return true;
    return (r.creator + " " + r.title + " " + r.format_type + " " + r.hook_pattern +
            " " + r.niche_category + " " + r.target_audience).toLowerCase().includes(q);
  });
  const isNum = COLS.find((c) => c.key === sortKey)?.num;
  view.sort((a, b) => isNum
    ? (numOf(a, sortKey) - numOf(b, sortKey)) * sortDir
    : String(a[sortKey] || "").localeCompare(String(b[sortKey] || "")) * sortDir);
  page = 0;
  renderTable();
}

function renderTable() {
  const total = view.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  page = Math.min(page, pages - 1);
  const slice = view.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  document.getElementById("row-count").textContent =
    total === ALL.length ? `${fmt(total)} videos` : `${fmt(total)} of ${fmt(ALL.length)}`;

  const host = document.getElementById("table-host");
  if (!total) {
    host.innerHTML = `<div class="table-wrap"><div class="no-results">No videos match those filters.</div></div>`;
  } else {
    host.innerHTML = `
      <div class="table-wrap"><table>
        <thead><tr>${COLS.map((c) => `
          <th class="sortable" data-key="${c.key}" scope="col">${c.label}${
            sortKey === c.key ? ` <span class="arrow">${sortDir === -1 ? "↓" : "↑"}</span>` : ""
          }</th>`).join("")}</tr></thead>
        <tbody>${slice.map((r) => `
          <tr>${COLS.map((c) => {
            const raw = r[c.key];
            if (c.num) {
              const v = parseFloat(raw);
              if (isNaN(v)) return `<td class="num">—</td>`;
              // Compact display, exact number on hover — 40.7M scans better than 40,700,000
              if (c.ratioPct) return `<td class="num">${(v * 100).toFixed(1)}%</td>`;
              return c.pct
                ? `<td class="num">${v.toFixed(2)}%</td>`
                : `<td class="num" title="${fmt(v)}">${compact(v)}</td>`;
            }
            if (c.key === "title") {
              const href = safeUrl(r.url);
              const label = escapeHtml(raw || "—");
              return `<td class="title" title="${escapeHtml(raw || "")}">${
                href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${label}</a>` : label}</td>`;
            }
            const dim = ["platform", "format_type", "hook_pattern", "niche_category", "target_audience",
                         "length_bucket", "cta_type", "visual_hook", "audio_trend", "hook_delivery", "data_source"].includes(c.key);
            return `<td class="${dim ? "dim" : ""}">${escapeHtml(raw || "—")}</td>`;
          }).join("")}</tr>`).join("")}
        </tbody>
      </table></div>`;
    host.querySelectorAll("th.sortable").forEach((th) => {
      th.addEventListener("click", () => {
        const k = th.dataset.key;
        if (sortKey === k) sortDir *= -1;
        else { sortKey = k; sortDir = COLS.find((c) => c.key === k)?.num ? -1 : 1; }
        applyFilters();
      });
    });
  }
  document.getElementById("page-info").textContent = `Page ${page + 1} of ${pages}`;
  document.getElementById("prev").disabled = page === 0;
  document.getElementById("next").disabled = page >= pages - 1;
}

function initControls() {
  for (const f of FILTERS) {
    const sel = document.getElementById(f.id);
    let values = [...new Set(ALL.map((r) => r[f.key]).filter(Boolean))].sort();
    // Unbounded vocabularies (audio track names) would make the dropdown
    // unusable — only offer values with enough rows to be worth filtering on.
    if (values.length > 40) {
      const counts = new Map();
      for (const r of ALL) counts.set(r[f.key], (counts.get(r[f.key]) || 0) + 1);
      values = values.filter((v) => (counts.get(v) || 0) >= 10);
    }
    sel.innerHTML = `<option value="">${f.label}</option>` +
      values.map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join("");
    sel.addEventListener("change", applyFilters);
  }
  let t;
  document.getElementById("search").addEventListener("input", () => {
    clearTimeout(t); t = setTimeout(applyFilters, 150);
  });
  document.getElementById("reset").addEventListener("click", () => {
    document.getElementById("search").value = "";
    FILTERS.forEach((f) => (document.getElementById(f.id).value = ""));
    applyFilters();
  });
  document.getElementById("prev").addEventListener("click", () => { page--; renderTable(); });
  document.getElementById("next").addEventListener("click", () => { page++; renderTable(); });
}

// ---------- Client brief ----------
// Sample-size floors. Below these a segment is noise, not a pattern — the
// scoreboard is only trustworthy if thin buckets are labelled as such.
const MIN_N_COMBO = 8;
const MIN_N_SINGLE = 15;
const MIN_N_NICHE = 30;   // below this, fall back to the whole database

const NICHE_KEYWORDS = {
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
    "platform", "cyber", "engineer", "saas", "app-dev", "robot"],
  "Lifestyle & Entertainment": ["lifestyle", "travel", "food", "recipe", "fashion", "beauty",
    "game", "gaming", "entertain", "movie", "style", "home", "pet"],
};

function inferNiche(rawUrl) {
  let hay = String(rawUrl || "").toLowerCase();
  try { const u = new URL(hay.includes("://") ? hay : "https://" + hay); hay = u.hostname + " " + u.pathname; } catch {}
  hay = hay.replace(/[^a-z]+/g, " ");
  let best = null, bestScore = 0;
  for (const [niche, words] of Object.entries(NICHE_KEYWORDS)) {
    let score = 0;
    for (const w of words) if (hay.includes(w)) score += w.length;  // longer match = stronger
    if (score > bestScore) { bestScore = score; best = niche; }
  }
  return { niche: best, score: bestScore };
}

// ---------- Site reading ----------
// A static page can't fetch a third-party site directly (CORS), so we go
// through public CORS-enabled readers, allowlisted in the CSP. Everything that
// comes back is UNTRUSTED TEXT: parsed inertly (DOMParser — scripts never
// execute) and always escaped before rendering.

function normalizeClientUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  try {
    const u = new URL(s.includes("://") ? s : "https://" + s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname.includes(".")) return null;
    return u.href;
  } catch { return null; }
}

/** Canonical key for "is this the same video?" across pasted variants —
    share links carry tracking queries, hosts vary (www./m.), YouTube has two
    URL shapes. Tracking params are dropped but YouTube's ?v= is the identity
    and is kept (youtu.be/ID becomes youtube.com/watch?v=ID). vm.tiktok.com
    short links are opaque redirects and can't be resolved client-side, so
    they stay their own key. */
function canonUrl(raw) {
  try {
    const s = String(raw || "").trim();
    const u = new URL(s.includes("://") ? s : "https://" + s);
    let host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
    let path = u.pathname.replace(/\/+$/, "");
    let key = "";
    if (host === "youtu.be") { key = "?v=" + path.slice(1); host = "youtube.com"; path = "/watch"; }
    else if (host === "youtube.com" && u.searchParams.get("v")) key = "?v=" + u.searchParams.get("v");
    return host + path + key;
  } catch { return String(raw || "").trim().replace(/\/$/, ""); }
}

async function fetchWithTimeout(url, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctl.signal, redirect: "follow" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.text();
  } finally { clearTimeout(t); }
}

/** Shared extraction — DOMParser never executes scripts in the parsed doc. */
function parseHtmlRead(html, via) {
  if (!html || html.length < 200) throw new Error("empty read");
  const doc = new DOMParser().parseFromString(html, "text/html");
  const meta = (sel) => doc.querySelector(sel)?.getAttribute("content") || "";
  const headings = [...doc.querySelectorAll("h1, h2, h3")]
    .map((h) => h.textContent.trim().replace(/\s+/g, " ")).filter((t) => t.length >= 2 && t.length <= 80);
  return {
    via,
    title: (doc.querySelector("title")?.textContent || meta('meta[property="og:title"]')).trim(),
    description: (meta('meta[name="description"]') || meta('meta[property="og:description"]')).trim(),
    headings,
    text: (doc.body?.textContent || "").replace(/\s+/g, " "),
  };
}

/** Route A: allorigins /get wraps the page HTML in JSON (its /raw endpoint is flaky). */
async function readViaAllOrigins(url) {
  const raw = await fetchWithTimeout(
    "https://api.allorigins.win/get?url=" + encodeURIComponent(url), 25000);
  const wrapped = JSON.parse(raw);
  const code = wrapped.status?.http_code;
  if (code && code >= 400) throw new Error("site returned " + code);
  return parseHtmlRead(wrapped.contents || "", "allorigins");
}

/** Route B: codetabs relays raw HTML. */
async function readViaCodetabs(url) {
  const html = await fetchWithTimeout(
    "https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent(url), 25000);
  return parseHtmlRead(html, "codetabs");
}

async function readClientSite(url) {
  try { return await readViaAllOrigins(url); }
  catch (e1) {
    try { return await readViaCodetabs(url); }
    catch (e2) { throw new Error(`allorigins: ${e1.message}; codetabs: ${e2.message}`); }
  }
}

// Headings that are site chrome, not product features.
const GENERIC_HEADINGS = new Set([
  "about", "about us", "contact", "contact us", "pricing", "plans", "login", "log in",
  "sign up", "sign in", "faq", "faqs", "blog", "privacy", "privacy policy", "terms",
  "terms of service", "careers", "home", "menu", "features", "resources", "support",
  "help", "download", "get started", "learn more", "overview", "company", "products",
  "solutions", "testimonials", "reviews", "newsletter", "subscribe", "follow us",
  "team", "our team", "mission", "search", "english", "table of contents",
]);

const AUDIENCE_KEYWORDS = {
  "Students": ["student", "study", "exam", "school", "college", "university", "class", "course", "nclex", "flashcard"],
  "Healthcare Professionals": ["nurse", "nursing", "clinician", "physician", "doctor", "emt", "paramedic", "patient care", "medical professional"],
  "Fitness Enthusiasts": ["workout", "gym", "athlete", "training plan", "lifter", "runner"],
  "Musicians & Creators": ["musician", "artist", "creator", "producer", "songwriter", "content creator"],
  "Entrepreneurs & Marketers": ["founder", "marketer", "agency", "business owner", "entrepreneur", "growth team"],
  "Developers & Founders": ["developer", "engineer", "api", "startup", "saas", "documentation"],
  "Young Professionals": ["professional", "career", "resume", "workplace", "job search"],
};

function analyzeSite(read, url) {
  const hay = (read.title + " " + read.description + " " +
    read.headings.join(" ") + " " + read.text.slice(0, 20000)).toLowerCase();

  // Niche: keyword occurrences weighted by specificity (length), capped so one
  // repeated word can't drown everything else.
  const scores = [];
  for (const [niche, words] of Object.entries(NICHE_KEYWORDS)) {
    let score = 0;
    for (const w of words) {
      const count = hay.split(w).length - 1;
      if (count) score += w.length * Math.min(count, 5);
    }
    if (score) scores.push({ niche, score });
  }
  scores.sort((a, b) => b.score - a.score);
  const confident = scores.length && (scores.length === 1 || scores[0].score >= scores[1].score * 1.4);

  // Features: real product headings, minus chrome.
  const feats = [];
  const seenF = new Set();
  for (const h of read.headings) {
    const clean = h.replace(/\s+/g, " ").trim();
    const k = clean.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
    if (!k || GENERIC_HEADINGS.has(k) || k.length < 4) continue;
    if (/cookie|privacy|©|copyright|all rights/i.test(clean)) continue;
    if (clean.split(" ").length > 9) continue;
    if (seenF.has(k)) continue;
    seenF.add(k);
    feats.push(clean);
    if (feats.length >= 8) break;
  }

  let audience = null, audScore = 0;
  for (const [aud, words] of Object.entries(AUDIENCE_KEYWORDS)) {
    let s = 0;
    for (const w of words) s += (hay.split(w).length - 1);
    if (s > audScore) { audScore = s; audience = aud; }
  }

  let brand = (read.title || "").split(/[|–—:·]/)[0].trim();
  if (!brand || brand.length > 40) {
    try { brand = new URL(url).hostname.replace(/^www\./, "").split(".")[0]; } catch { brand = "the product"; }
  }

  return {
    brand, feats, audience,
    niche: scores[0]?.niche || null,
    nicheRunnerUp: scores[1]?.niche || null,
    confident,
    words: Math.round(read.text.split(/\s+/).length),
  };
}

// Starter hook per hook pattern, grounded in the client's own brand/feature.
// Deterministic templates + escaped insertions — untrusted text never executes.
function starterHook(hookPattern, brand, feat) {
  const f = feat || "this";
  const t = {
    "Curiosity Gap": `Nobody tells you what ${f} actually does — until you see this`,
    "Bold Claim": `${brand} just made everything else feel outdated`,
    "Surprising Stat": `[stat] people struggle with this — ${brand} fixes it in minutes`,
    "Relatable Pain": `POV: you're still doing this manually instead of using ${brand}`,
    "Us vs Them": `People who use ${brand} vs people who don't`,
    "Question": `Why is nobody talking about ${f}?`,
    "Warning": `Stop doing this before you've tried ${brand}`,
    "Social Proof": `Everyone's quietly switching to ${brand} — here's why`,
    "Transformation": `My week before ${brand} vs after`,
    "No Hook": `${brand}. ${f}. That's the video.`,
    "Direct CTA": `Search ${brand} right now — you'll see why in ten seconds`,
    "Audience Call-Out": `If you're serious about this — ${brand} is for you. I gotchu`,
    "Emotional Share": `Honestly? ${brand} is the first thing that's made ${f} feel doable`,
  };
  return t[hookPattern] || `Show ${f} in the first two seconds — no intro`;
}

// ---------- Video embeds ----------
// We don't host any video — playback uses each platform's official embed
// endpoint in a sandboxed iframe (frame-src allowlisted in the CSP). TikTok and
// YouTube embed reliably; Instagram sometimes refuses without login,
// so every card keeps an "open on platform" link as the fallback.
//
// Shelf cards are STATIC until clicked: a real thumbnail + play button, no
// iframe. Embeds auto-animate (TikTok especially), and 24 of them at once
// makes the shelf unscannable. One click loads that one video's player.

const TT_THUMBS = new Map();   // video url -> thumbnail url (from TikTok oEmbed)

function thumbFor(row) {
  const p = (row.platform || "").toLowerCase();
  const url = String(row.url || "");
  if (p === "youtube") {
    const id = (url.match(/(?:shorts\/|watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{6,})/) || [])[1];
    return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
  }
  if (p === "tiktok") return TT_THUMBS.get(url) || null;
  return null;   // instagram: no keyless thumbnail — placeholder card
}

// ---- Covers we host ourselves ----
// pipeline/fetch_covers.py already caches an opening frame per video, and
// upload_covers.py publishes them to the PUBLIC lynxr-covers bucket under the
// same key process_adaptations.py uses for creator covers:
//
//     sha1(canonUrl(url)).slice(0, 20) + ".jpg"
//
// This is the only cover source that works for INSTAGRAM — it publishes no
// keyless thumbnail endpoint and its CDN is not in img-src — and it saves the
// per-card oEmbed round-trip to tiktok.com for the rest.
// Lazy, not a top-level const: SB_URL is declared further down the file, so
// reading it here at evaluation time would hit the temporal dead zone and throw
// before the app ever boots.
const coverBase = () => SB_URL + "/storage/v1/object/public/lynxr-covers/";
const HOSTED_COVERS = new Map();   // canonical url -> cover url ("" = none)

async function coverKey(url) {
  const bytes = new TextEncoder().encode(canonUrl(url));
  const hash = await crypto.subtle.digest("SHA-1", bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0"))
    .join("").slice(0, 20);
}

/** Point every waiting frame at its hosted cover, if one was published. */
function fillHostedCovers(rows) {
  for (const r of rows) {
    const url = String(r.url || "");
    if (!url || HOSTED_COVERS.has(url)) continue;
    HOSTED_COVERS.set(url, "");            // in-flight guard
    coverKey(url).then((key) => {
      const src = coverBase() + key + ".jpg";
      // Probe before swapping: a row whose cover was never uploaded would
      // otherwise replace a working TikTok/YouTube thumbnail with a broken one.
      const probe = new Image();
      probe.onload = () => {
        HOSTED_COVERS.set(url, src);
        document.querySelectorAll(`[data-url="${CSS.escape(url)}"]`).forEach((host) => {
          // Empty slots only. Swapping a ytimg thumbnail for ours was tried and
          // reverted: fetch_covers.py SOURCED the YouTube covers from ytimg, so
          // ours are 360x270 — the same 4:3 — and the swap bought nothing but an
          // extra request per row. object-fit below is what actually fixes the
          // shape mismatch.
          const slot = host.querySelector(".vthumb-pending, .vthumb-none");
          if (!slot) return;               // already has a real thumbnail
          const img = document.createElement("img");
          img.className = "vthumb";
          img.src = src;
          img.alt = "";
          img.loading = "lazy";
          slot.replaceWith(img);
        });
      };
      probe.src = src;
    }).catch(() => {});
  }
}

/** Resolve TikTok thumbnails via oEmbed and drop them into waiting cards. */
function fillTikTokThumbs(rows) {
  for (const r of rows) {
    const url = String(r.url || "");
    if ((r.platform || "").toLowerCase() !== "tiktok" || !url || TT_THUMBS.has(url)) continue;
    fetch("https://www.tiktok.com/oembed?url=" + encodeURIComponent(url))
      .then((res) => res.ok ? res.json() : null)
      .then((d) => {
        const t = d && typeof d.thumbnail_url === "string" ? d.thumbnail_url : null;
        if (!t || !/^https:\/\/[^/]*tiktokcdn[^/]*\//.test(t)) return;
        TT_THUMBS.set(url, t);
        // Any data-url host, not just .vframe — blueprint rows use .bp-thumb.
        document.querySelectorAll(`[data-url="${CSS.escape(url)}"] .vthumb-pending`)
          .forEach((el) => {
            const img = document.createElement("img");
            img.className = "vthumb";
            img.src = t;
            img.alt = "";
            img.loading = "lazy";
            el.replaceWith(img);
          });
      })
      .catch(() => {});
  }
}

/** Swap a static frame for the live player (the one deliberate click). */
function playInFrame(frameEl, row) {
  const emb = embedFor(row);
  if (!emb) return;
  const iframe = document.createElement("iframe");
  // autoplay so the click that loaded the player is also the click that plays
  iframe.src = emb.src + (emb.src.includes("youtube-nocookie") ? "?autoplay=1&playsinline=1" : "");
  iframe.setAttribute("scrolling", "no");
  iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-popups");
  iframe.setAttribute("referrerpolicy", "no-referrer");
  iframe.setAttribute("title", "Video player");
  frameEl.classList.add("playing");
  frameEl.replaceChildren(iframe);
}

function frameHtml(row) {
  const emb = embedFor(row);
  const thumb = thumbFor(row);
  const pending = !thumb && (row.platform || "").toLowerCase() === "tiktok";
  return `
    <div class="vframe ${emb ? emb.cls : ""}" data-url="${escapeHtml(String(row.url || ""))}">
      ${thumb ? `<img class="vthumb" src="${escapeHtml(thumb)}" alt="" loading="lazy">`
        : `<div class="${pending ? "vthumb-pending" : "vthumb-none"}">${pending ? "" : escapeHtml(row.platform || "video")}</div>`}
      ${emb ? `<button type="button" class="vplay" aria-label="Play video">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>
      </button>` : ""}
    </div>`;
}
/** The views chip on a card's cover: creator.js's eye glyph (EYE_SVG) and the
    count, with the word kept for screen readers. `text` is already compacted. */
function viewsChipHtml(text, title = "") {
  return `<span class="vchip vviews"${title ? ` title="${escapeHtml(title)}"` : ""}>`
    + `<svg class="ico-eye" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" `
    + `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">`
    + `<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`
    + `${escapeHtml(text)}<span class="sr-only"> views</span></span>`;
}
// The creator twin of this function, embedForUrl(), was removed 2026-08-24
// when the creator app moved to self-hosted 480p clips played in a native
// <video> — see creator.js's refPlayHtml(). No file needs to be kept in sync
// with this one any more; the agency shelf, modal and viewer below still use
// embeds and this function is unchanged.
function embedFor(row) {
  const url = String(row.url || "");
  const p = (row.platform || "").toLowerCase();
  // cls drives the frame's aspect ratio: TikTok/Instagram embeds carry header +
  // caption chrome below the video, so their frames must be taller than 9:16 or
  // the iframe scrolls internally.
  if (p === "tiktok") {
    const id = /^\d{15,}$/.test(row.video_id) ? row.video_id : (url.match(/video\/(\d+)/) || [])[1];
    return id ? { src: `https://www.tiktok.com/embed/v2/${id}`, cls: "vf-tiktok" } : null;
  }
  if (p === "youtube") {
    const id = (url.match(/(?:shorts\/|watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{6,})/) || [])[1];
    return id ? { src: `https://www.youtube-nocookie.com/embed/${id}`, cls: url.includes("/shorts/") ? "vf-short" : "vf-wide" } : null;
  }
  if (p === "instagram") {
    const code = (url.match(/(?:reel|reels|p)\/([A-Za-z0-9_-]+)/) || [])[1];
    return code ? { src: `https://www.instagram.com/reel/${code}/embed/`, cls: "vf-insta" } : null;
  }
  return null;
}

// ---------- Tailored scripts ----------
// Deterministic beat templates per format from the locked taxonomy, filled with
// the client's brand, features, and audience from the site analysis. Escaped at
// render time; the exporter escapes for XML separately.
/** The recreation blueprint: exactly what a creator needs to remake the
    video. Spoken words verbatim on the video's REAL timestamps (Whisper
    segments), each beat annotated with what's on screen at that moment
    (shot description + on-screen text, read from extracted frames). Silent
    videos get a shot-by-shot plan — their script IS the screen.
    Returns null when the row has no evidence (then the labeled template runs). */
function realScript(row) {
  const parse = (v) => { try { return JSON.parse(v || "[]"); } catch { return []; } };
  const segs = parse(row.transcript_segments);     // [[start, end, "words"], ...]
  const shots = parse(row.visual_cues);            // [{t, visual, onscreen_text}, ...]
  const raw = (row.transcript || "").trim();

  const shotAt = (a, b) => {
    // Best shot for a time window: prefer inside it, else the nearest.
    let best = null, bestD = Infinity;
    for (const s of shots) {
      const d = s.t >= a && s.t < b ? 0 : Math.min(Math.abs(s.t - a), Math.abs(s.t - b));
      if (d < bestD) { best = s; bestD = d; }
    }
    return bestD <= 4 ? best : null;
  };
  const screenNote = (s) => {
    if (!s) return "";
    const txt = (s.onscreen_text || "").trim();
    return `\n   ON SCREEN: ${s.visual}${txt ? ` — text: “${txt}”` : ""}`;
  };

  // Path 1 — spoken video with real timestamps: beats are the actual segments,
  // grouped to ~5 readable beats, each with its moment's visual.
  if (segs.length) {
    const total = segs[segs.length - 1][1] || 1;
    const target = Math.max(4, total / 5);
    const beats = [];
    let curStart = segs[0][0], curEnd = segs[0][1], curText = [];
    const flush = () => {
      if (!curText.length) return;
      beats.push(`[${Math.round(curStart)}–${Math.round(curEnd)}s] ${curText.join(" ")}`
        + screenNote(shotAt(curStart, curEnd)));
      curText = [];
    };
    for (const [s, e, text] of segs) {
      if (curText.length && (e - curStart) > target) { flush(); curStart = s; }
      curEnd = e;
      curText.push(text.trim());
    }
    flush();
    return {
      heading: `${row.format_type || "Format"} — full recreation blueprint (verbatim words + what's on screen)`,
      hook: (row.hook_spoken || segs[0][2] || "").trim(),
      beats,
      cta: "",
      real: true,
    };
  }

  // Path 2 — silent video with a shot list: the screen IS the script.
  if (shots.length) {
    const beats = shots.map((s) => {
      const txt = (s.onscreen_text || "").trim();
      return `[${Math.round(s.t)}s] ${s.visual}${txt ? ` — on-screen text: “${txt}”` : ""}`;
    });
    const firstTxt = shots.map((s) => (s.onscreen_text || "").trim()).find(Boolean);
    return {
      heading: `${row.format_type || "Format"} — shot-by-shot plan (no speech; the screen carries it)`,
      hook: firstTxt || shots[0].visual,
      beats,
      cta: "",
      real: true,
    };
  }

  // Path 3 — transcript text only (no timestamps yet): estimated beat timing.
  if (raw.length < 40) return null;
  const sents = (raw.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [raw]).map((s) => s.trim()).filter(Boolean);
  const mid = { "0–10s": 8, "11–20s": 16, "21–34s": 27, "35–59s": 45, "60s+": 70 }[row.length_bucket];
  const secs = mid || Math.max(8, Math.round(raw.split(/\s+/).length / 2.5));
  const nBeats = Math.min(4, sents.length);
  const perBeat = Math.ceil(sents.length / nBeats);
  const totalChars = raw.length || 1;
  const beats = [];
  let t = 0;
  for (let i = 0; i < sents.length; i += perBeat) {
    const group = sents.slice(i, i + perBeat);
    const span = Math.max(1, Math.round((group.join(" ").length / totalChars) * secs));
    beats.push(`[${t}–${Math.min(t + span, secs)}s] ${group.join(" ")}` + screenNote(shotAt(t, t + span)));
    t += span;
  }
  return {
    heading: `${row.format_type || "Format"} — the video's exact script (verbatim)`,
    hook: (row.hook_spoken || sents[0] || "").trim(),
    beats,
    cta: "",
    real: true,
  };
}

function tailoredScript(row, ctx, slot) {
  // Self-heal: an item saved before its video was fully ingested upgrades to
  // the database row (real transcript, tags, shots) the moment it exists.
  if (row && !row.transcript && row.url) {
    const full = URL_INDEX.get(canonUrl(row.url));
    if (full && full.transcript) row = { ...row, ...full };
  }
  const real = realScript(row);
  if (real) return real;
  const brand = ctx?.brand || "the product";
  const feats = ctx?.feats?.length ? ctx.feats : ["the core feature"];
  const f1 = feats[slot % feats.length];
  const f2 = feats[(slot + 1) % feats.length];
  const aud = ctx?.audience || "your audience";
  const hook = starterHook(row.hook_pattern, brand, f1);
  const fmtName = row.format_type || "Other";

  const beats = {
    "Talking Head": [
      `[0–2s] To camera, no intro: “${hook}”`,
      `[2–8s] Name the pain ${aud.toLowerCase()} feel before ${brand} — one concrete moment, not a list.`,
      `[8–20s] Show ${brand} solving it. Lead with ${f1} — one screen, one action, real pace.`,
      `[20–28s] Payoff: what changed. Mention ${f2} in one sentence as the “and it also…”`,
    ],
    "Listicle": [
      `[0–2s] Text + VO: “${hook}”`,
      `[2–10s] #1 — ${f1}: show it doing the thing, count on screen.`,
      `[10–18s] #2 — ${f2}: cut fast, keep each item under 8s.`,
      `[18–26s] #3 — the sleeper feature nobody expects. Save the best for last.`,
    ],
    "Screen Demo": [
      `[0–2s] Screen recording already mid-action, VO: “${hook}”`,
      `[2–12s] Walk ${f1} start-to-finish. Zoom on taps. No menus tour — one task.`,
      `[12–22s] The result on screen. Before/after split if possible.`,
    ],
    "POV": [
      `[0–2s] Text overlay: “POV: ${aud.toLowerCase()} discovering ${brand} for the first time”`,
      `[2–12s] Act the scenario — the frustration first, then ${f1} as the turn.`,
      `[12–20s] The after-state. Underplay it; let the contrast land.`,
    ],
    "Skit": [
      `[0–2s] Character A mid-crisis: “${hook}”`,
      `[2–14s] Character B (or future-you) solves it with ${brand} — show ${f1} on a phone.`,
      `[14–24s] Punchline callback to the opening crisis.`,
    ],
    "Story Time": [
      `[0–2s] “${hook}” — face to camera, sat down, real.`,
      `[2–15s] The story: where ${aud.toLowerCase()} hit the wall. Specifics sell it.`,
      `[15–25s] How ${brand} (${f1}) changed the ending. Keep it one beat, not an ad read.`,
    ],
    "Green Screen": [
      `[0–2s] You over a screenshot of the client's own site/app: “${hook}”`,
      `[2–14s] Point at ${f1} on screen behind you — react, don't narrate the UI.`,
      `[14–22s] Swap background to the results screen. One-line verdict.`,
    ],
    "Voiceover B-roll": [
      `[0–2s] VO over motion: “${hook}”`,
      `[2–14s] B-roll of the routine ${aud.toLowerCase()} know too well; VO ties it to ${f1}.`,
      `[14–24s] Product close on ${f2}; VO lands the one-sentence pitch.`,
    ],
    "Reaction / Duet": [
      `[0–2s] React to a viral clip in this niche: “${hook}”`,
      `[2–14s] Pause it where it goes wrong — show how ${brand} (${f1}) handles it.`,
      `[14–22s] Side-by-side verdict.`,
    ],
    "Meme / Trend Clip": [
      `[0–2s] Current trend audio; on-screen text: “${hook}” — you emote, don't speak.`,
      `[2–8s] Hold the bit. The text carries the joke about life before ${brand}.`,
      `[8–12s] One beat only: phone flashes ${f1} on screen. No feature tour — the wink is the sell.`,
    ],
  };
  const fallback = [
    `[0–2s] Open on the strongest visual you have, line: “${hook}”`,
    `[2–12s] One problem, one solution: ${brand}'s ${f1}, shown not told.`,
    `[12–22s] Result + one-line payoff for ${aud.toLowerCase()}.`,
  ];
  return {
    heading: `${fmtName} × ${row.hook_pattern || "Other"} — pattern template (no transcript yet)`,
    hook,
    beats: beats[fmtName] || fallback,
    cta: "",                                     // no CTA in a brief (owner, 2026-11-05)
  };
}

/** Pull the real spoken words for a set of rows from Supabase and attach them
    in place. Rows picked into a brief keep the fields, so saved briefs carry
    the real scripts. Fails silently (template fallback) if the columns don't
    exist yet or the query errors. */
async function enrichTranscripts(rows) {
  const need = rows.filter((r) => r.transcript === undefined && !r._client && r.video_id);
  if (!need.length) return;
  const ids = [...new Set(need.map((r) => `"${String(r.video_id).replace(/"/g, "")}"`))];
  // If the full select fails (a column not migrated yet), retry with ever
  // smaller column sets — partial evidence beats template fallback.
  const selects = [
    "platform,video_id,hook_spoken,transcript,transcript_segments,visual_cues",
    "platform,video_id,hook_spoken,transcript",
    "platform,video_id",
  ];
  let got = [];
  for (const sel of selects) {
    try {
      got = await sbFetch(`/rest/v1/lynxr_videos?select=${sel}&video_id=in.(${ids.join(",")})`);
      break;
    } catch { /* try the next, smaller select */ }
  }
  const byKey = new Map(got.map((g) => [`${g.platform}|${g.video_id}`, g]));
  for (const r of rows) {
    const g = byKey.get(`${r.platform}|${r.video_id}`);
    r.hook_spoken = g?.hook_spoken || "";
    r.transcript = g?.transcript || "";
    r.transcript_segments = g?.transcript_segments || "";
    r.visual_cues = g?.visual_cues || "";
  }
}


// ---------- Target-demographic scoring ----------

/** How well a video speaks to the client's target avatar. Two signals:
    the structured audience tag (exact match boosted, clearly-other demoted)
    and keyword overlap between the avatar description and the caption. Small
    multipliers — the avatar tilts the ranking, it doesn't replace it. */
const AVATAR_STOP = new Set(("the,a,an,and,or,of,to,in,on,for,with,who,that,they,their,them,is,are,was,be," +
  "between,into,who,what,when,really,very,just,like,about,from,this,these,those,her,his,she,he").split(","));
function avatarWords(text) {
  return [...new Set(((text || "").toLowerCase().match(/[a-z][a-z-]{3,}/g) || []))]
    .filter((w) => !AVATAR_STOP.has(w)).slice(0, 24);
}
function avatarBoost(r, ctx) {
  let b = 1;
  if (ctx?.audience && r.target_audience) {
    if (r.target_audience === ctx.audience) b *= 1.15;
    else if (r.target_audience !== "Other") b *= 0.94;
  }
  const words = ctx?._avatarWords;
  if (words?.length) {
    const hay = (r.title || "").toLowerCase();
    let hits = 0;
    for (const w of words) if (hay.includes(w)) hits++;
    b *= 1 + Math.min(0.25, hits * 0.05);
  }
  return b;
}

// ---------- Client-matched video suggestions ----------
// The shelf ranks FORMATS (buildShelf groups by format × hook and ranks the
// combo). This ranks VIDEOS, because a format's aggregate hides its own
// winners: Talking Head is the worst format by median reach in this corpus and
// still supplies the most individual overperformers.
//
// The obvious score is `views / avg_views_of_similar` — the column the pipeline
// already ships. Measured on the master CSV it has two defects that make it
// wrong to use raw:
//
//  1. Its group key is (niche, format, hook) with NO platform, so it compares a
//     YouTube Short against viral TikToks. Median score by platform: tiktok
//     0.204, instagram 0.110, youtube 0.012 — a 17× handicap that removed
//     YouTube from the top 200 entirely (0 rows).
//  2. It is a MEAN, so one 10M-view clip in a pocket makes every other member
//     look like a failure. Corpus median score was 0.128 — i.e. "the typical
//     video loses to its own pocket by 8×", which is an artefact, not a fact.
//
// So the denominator is rebuilt here: same grouping PLUS platform, and a MEDIAN
// over measured rows only — the same guard renderShelf's srcMedian uses. That
// puts the corpus median back at 1.00 and 50.5% of videos above their pocket,
// which is what "beat the typical video like you" should mean.
const POCKET_MIN = 12;      // members before a pocket's median is worth trusting
const OUTLIER_PCT = 0.97;   // top 3% of beaters are lottery wins, not plays
const SUGGEST_CAP = 2;      // per format × hook, so one pocket can't fill the list
let POCKETS = null;         // Map(pocketKey -> median views), memoized against ALL
let POCKETS_FOR = null;

// ---- Opportunity score: 1–10 on the VIDEO TYPE ----
// "43.3× its pocket" was accurate and unreadable. This answers the question a
// brief actually asks — should we make this kind of video? — on two axes:
//
//   ROOM   how crowded this type is: its share of every video in the same
//          niche on the same platform. Less crowded is better.
//   REACH  how it performs: its median views against the median type in that
//          same niche+platform. Higher is better.
//
// A "type" is format × hook, scoped to niche × platform — scoping matters,
// because a TikTok median compared against a YouTube one is meaningless.
// 1 = crowded AND weak (don't bother). 10 = rare AND strong (go now).
//
// The four bounds are the measured p10/p90 of each axis across all 192 types
// with >= POCKET_MIN members, so the scale is calibrated to this corpus rather
// than invented. Log-scaled: both distributions are heavily skewed (share runs
// 1.8%→29%, reach 0.26×→3.04× with a 250× tail). The resulting spread over
// scriptable types is a clean curve from 2 to 10.
const SHARE_LO = 0.018, SHARE_HI = 0.293;
const REACH_LO = 0.26,  REACH_HI = 3.04;
const TYPE_MIN_PEERS = 3;   // a scope needs a few types before ranking means anything
let TYPE_SCORES = null, TYPE_SCORES_FOR = null;

const typeKey = (r) =>
  [r.niche_category, r.platform, r.format_type, r.hook_pattern].join("|");

/** log-normalise x into 0..1 between lo and hi. */
function logNorm(x, lo, hi) {
  if (!(x > 0)) return 0;
  const t = (Math.log(x) - Math.log(lo)) / (Math.log(hi) - Math.log(lo));
  return Math.max(0, Math.min(1, t));
}

/** Map(typeKey -> {score, room, reach, n, med}) over the whole corpus. */
function buildTypeScores(rows) {
  if (TYPE_SCORES && TYPE_SCORES_FOR === rows) return TYPE_SCORES;
  const groups = new Map();
  for (const r of rows) {
    if (views(r) <= 0) continue;
    if (!r.niche_category || !r.platform || !r.format_type || !r.hook_pattern) continue;
    const k = typeKey(r);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(views(r));
  }
  // Scope = niche × platform. Both axes are measured inside it.
  const scopes = new Map();
  for (const [k, vs] of groups) {
    if (vs.length < POCKET_MIN) continue;
    const s = k.split("|").slice(0, 2).join("|");
    if (!scopes.has(s)) scopes.set(s, []);
    scopes.get(s).push({ k, n: vs.length, med: median(vs) });
  }
  TYPE_SCORES = new Map();
  for (const [, types] of scopes) {
    if (types.length < TYPE_MIN_PEERS) continue;
    const total = types.reduce((a, t) => a + t.n, 0);
    const scopeMed = median(types.map((t) => t.med)) || 1;
    for (const t of types) {
      const share = t.n / total;
      const reach = t.med / scopeMed;
      const room = 1 - logNorm(share, SHARE_LO, SHARE_HI);
      const good = logNorm(reach, REACH_LO, REACH_HI);
      TYPE_SCORES.set(t.k, {
        score: Math.round(1 + 9 * (0.5 * room + 0.5 * good)),
        room, reach, share, n: t.n, med: t.med,
      });
    }
  }
  TYPE_SCORES_FOR = rows;
  return TYPE_SCORES;
}

/** The 1–10 for this video's type, or null when its type is too thin to judge. */
const typeScore = (r) => buildTypeScores(ALL).get(typeKey(r)) || null;

/** Plain-English read of a score, for the chip's tooltip and the details row. */
function scoreVerdict(s) {
  if (s >= 9) return "wide open and performing — make this now";
  if (s >= 7) return "room to run, and it performs";
  if (s >= 5) return "workable — middle of the pack on both counts";
  if (s >= 3) return "crowded or underperforming — needs a strong angle";
  return "saturated and weak — don't bother";
}

// ---- What counts as organic UGC you could actually remake ----
// The shelf was surfacing 11–23M-view runway reposts and meme aggregators.
// Those top every performance sort and are worthless as a brief: there is no
// script to tweak and no creator to imitate. Three gates fix it, measured on
// the master CSV:
//
//  · FORMAT. "Meme / Trend Clip" (1,724 rows) is the repost bucket and
//    "Reaction / Duet" is commentary on someone else's video. Neither is a
//    thing you write a script for. Everything else in the taxonomy is.
//  · CREATOR SIZE. `creator_followers` fills 70% of rows: median 8,157,
//    p90 74,100, max 3.2M. A 3M-follower media brand pulling 11M views is not
//    reproducible by a UGC creator; an 8K-follower account pulling 200K is
//    exactly the thing to copy. Unknown followers are KEPT — dropping the 30%
//    blind rows costs more than it buys.
//  · VIEW CEILING. Corpus p95 is 2.5M and p99 is 9.6M, so the tail is where
//    the lottery winners live. Each niche's own p95 is the cut.
const SCRIPTABLE_FORMATS = new Set([
  "Talking Head", "Listicle", "Story Time", "Screen Demo",
  "Voiceover B-roll", "POV", "Skit", "Green Screen",
]);
const MEGA_FOLLOWERS = 500000;
const VIEW_CEILING_PCT = 0.95;

const pocketKey = (r) =>
  [r.niche_category, r.format_type, r.hook_pattern, r.platform].join("|");

/** Median views per (niche × format × hook × platform), over measured rows. */
function buildPockets(rows) {
  if (POCKETS && POCKETS_FOR === rows) return POCKETS;
  const groups = new Map();
  for (const r of rows) {
    // 0 views means "the platform never told us" far more often than "nobody
    // watched" — yt-dlp returns no count for Instagram Reels at all. Averaging
    // those in collapses a pocket to 0 and every measured member then scores as
    // its raw view count. Same trap renderShelf documents.
    if (views(r) <= 0) continue;
    if (!r.niche_category || !r.format_type || !r.hook_pattern || !r.platform) continue;
    const k = pocketKey(r);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(views(r));
  }
  POCKETS = new Map();
  for (const [k, vs] of groups) {
    if (vs.length < POCKET_MIN) continue;
    const m = median(vs);
    if (m > 0) POCKETS.set(k, { med: m, n: vs.length });
  }
  POCKETS_FOR = rows;
  return POCKETS;
}

/** How far this ONE video beat the typical video in its own pocket. */
function videoEdge(r) {
  const p = buildPockets(ALL).get(pocketKey(r));
  if (!p || views(r) <= 0) return null;
  return { x: views(r) / p.med, med: p.med, n: p.n };
}

/** Per-video picks for a client: videos in their niche that beat their own
    pocket, tilted by the client's target audience and avatar, minus anything
    they have already been briefed. */
// suggestionsBoxHtml builds the cards and bindSuggestions re-derives the same
// rows to wire them up, so an unmemoized call scores the whole corpus twice on
// every client-page render. Keyed on everything that can change the answer.
let SUGGEST_CACHE = null;

function clientSuggestions(client, count = 8) {
  const cacheKey = [client.id, client.niche, client.briefs?.length,
                    client.ctx?.audience, client.ctx?.avatar, count].join(" ");
  if (SUGGEST_CACHE && SUGGEST_CACHE.key === cacheKey && SUGGEST_CACHE.rows === ALL)
    return SUGGEST_CACHE.val;

  const niche = client.niche || "";
  let pool = niche ? ALL.filter((r) => r.niche_category === niche) : ALL;
  let widened = false;
  if (niche && pool.length < MIN_N_NICHE) { pool = ALL; widened = true; }

  // Never re-suggest a video this client has already been given.
  const briefed = new Set();
  for (const b of client.briefs || []) for (const it of b.items || []) briefed.add(rowKey(it));

  // Shallow copy: avatarBoost caches its keyword list on the ctx, and the
  // client record is persisted — don't write scratch state into it.
  const ctx = { ...(client.ctx || {}) };
  ctx._avatarWords = avatarWords(ctx.avatar);

  // This niche's own view ceiling — above it you are looking at a lottery win,
  // not a play. Taken per-niche because Health & Medical tops out around 280K
  // while Fashion & Beauty runs to 3.5M; one global number would gut the first
  // and let the second through.
  const poolViews = pool.map(views).filter((v) => v > 0).sort((a, b) => a - b);
  const viewCeiling = poolViews.length
    ? poolViews[Math.floor(poolViews.length * VIEW_CEILING_PCT)] : Infinity;

  // The 1-10 LEADS the ranking; the per-video edge only orders videos that
  // share a score. As a multiplicative tilt it was useless — `edge` spans
  // orders of magnitude, so it swamped a 0.55-1.5 factor and the top six cards
  // came back 5,5,6,6,7,6 while 10/10 types sat unseen further down. The whole
  // point of the score is "make this kind of video", so it has to sort first.
  // Unscored types rank as a 5 rather than being buried.
  const typeRank = (r) => (typeScore(r)?.score ?? 5);

  // Count WHY rows drop out, so an empty section can say which wall it hit
  // instead of rendering nothing and looking broken.
  let playable = 0, pocketed = 0, seenBefore = 0, notUgc = 0;
  const scored = [];
  for (const r of pool) {
    if (briefed.has(rowKey(r))) { seenBefore++; continue; }
    if (!embedFor(r)) continue;              // must be playable in the page
    playable++;
    // Organic-UGC gates — see SCRIPTABLE_FORMATS above for the measurements.
    const followers = parseFloat(r.creator_followers);
    if (!SCRIPTABLE_FORMATS.has(r.format_type)
        || (followers && followers > MEGA_FOLLOWERS)
        || views(r) > viewCeiling) { notUgc++; continue; }
    const edge = videoEdge(r);
    if (!edge) continue;                     // its pocket is too thin to judge
    pocketed++;
    if (edge.x < 1) continue;                // must beat the typical video like it
    scored.push({ row: r, edge, tier: typeRank(r), score: edge.x * avatarBoost(r, ctx) });
  }
  const stats = { widened, pool: pool.length, playable, pocketed, seenBefore,
                  notUgc, beat: scored.length };
  const memo = (val) => { SUGGEST_CACHE = { key: cacheKey, rows: ALL, val }; return val; };
  if (!scored.length) return memo({ picks: [], ...stats });

  // Belt and braces on top of the view ceiling: within what survived, drop the
  // top 3% by edge. The ceiling catches absolute outliers, this catches a video
  // that beat a very small pocket by an implausible multiple.
  const cut = [...scored].sort((a, b) => a.edge.x - b.edge.x)
    [Math.floor(scored.length * OUTLIER_PCT)]?.edge.x ?? Infinity;

  const picks = [];
  const perCombo = new Map();
  const byTierThenEdge = (a, b) => (b.tier - a.tier) || (b.score - a.score);
  for (const s of scored.filter((s) => s.edge.x <= cut).sort(byTierThenEdge)) {
    const k = `${s.row.format_type}×${s.row.hook_pattern}`;
    if ((perCombo.get(k) || 0) >= SUGGEST_CAP) continue;
    perCombo.set(k, (perCombo.get(k) || 0) + 1);
    picks.push(s);
    if (picks.length >= count) break;
  }
  return memo({ picks, ...stats, cut });
}

// ---------- Brief cart ----------
// ANY SIZE (owner, 2026-09-22: "it won't let me save the brief unless i got 10 videos in there,
// just make it so i can make the brief at any amount"). There was one number, 10, acting as BOTH
// the floor for Save and the ceiling for picking. Both are gone: one video is a brief, and there
// is no upper stop. Scripts still differ per slot — tailoredScript() indexes its features
// with slot % length, so slot 11 reads as well as slot 1.
let CART = new Map();        // rowKey -> row
/* rowKey -> { beats, hook, cta }, for scripts edited in the video modal before the brief exists
   (each part only once edited; hook / cta may be "" = cleared). The rows are the shared database
   rows, so an edit cannot be written onto them; it waits here and becomes the saved item's
   editedBeats / editedHook / editedCta when the brief is saved. Cleared with the cart. */
let DRAFT_EDITS = new Map();
/** A draft as the saved item's override fields. */
function agDraftFields(d) {
  const o = {};
  if (d.beats) o.editedBeats = d.beats;
  if (d.hook != null) o.editedHook = d.hook;
  if (d.cta != null) o.editedCta = d.cta;
  return o;
}

const rowKey = (r) => (r.platform || "") + "|" + (r.video_id || r.url || r.title);

function buildShelf(pool, relative, count = 24) {
  // Trend-first ranking: a video earns its slot because its format × hook
  // combo performs REPEATEDLY, not because it alone blew up. Combos need
  // MIN_COMBO tagged videos; they're ranked by the median index of their
  // members (robust to one lucky outlier). From each combo we surface the
  // upper-middle band — the videos that show the trend is reproducible —
  // and explicitly skip the single biggest outlier in large combos.
  const MIN_COMBO = 4;
  const byCombo = new Map();
  for (const r of pool) {
    if (!embedFor(r)) continue;
    if (!r.format_type || !r.hook_pattern) continue;
    const k = `${r.format_type}×${r.hook_pattern}`;
    if (!byCombo.has(k)) byCombo.set(k, []);
    byCombo.get(k).push(r);
  }
  const combos = [...byCombo.entries()]
    .filter(([, list]) => list.length >= MIN_COMBO)
    .map(([, list]) => {
      list.sort((a, b) => relative(a) - relative(b));           // ascending
      return { list, med: relative(list[Math.floor(list.length / 2)]) };
    })
    .sort((a, b) => b.med - a.med);

  // Per-combo queue: from the median up, best-first, minus the top outlier
  // when the combo is big enough to afford dropping it. Cap 3 per combo so
  // one strong combo can't fill the shelf.
  const queues = combos.map(({ list }) => {
    const lo = Math.floor(list.length / 2);
    const hi = list.length >= 8 ? list.length - 1 : list.length;
    return list.slice(lo, hi).reverse().slice(0, 3);
  });

  const seen = new Set();
  const shelf = [];
  let added = true;
  while (shelf.length < count && added) {
    added = false;
    for (const q of queues) {
      if (q.length && shelf.length < count) {
        const r = q.shift();
        if (!seen.has(rowKey(r))) { shelf.push(r); seen.add(rowKey(r)); }
        added = true;
      }
    }
  }

  // Small or thinly-tagged pools may not fill from combos — top up with the
  // best remaining individuals so the shelf is never short.
  if (shelf.length < count) {
    const rest = pool.filter((r) => embedFor(r) && !seen.has(rowKey(r)))
      .sort((a, b) => relative(b) - relative(a));
    for (const r of rest) {
      if (shelf.length >= count) break;
      shelf.push(r); seen.add(rowKey(r));
    }
  }
  return shelf;
}

function trayHtml() {
  const n = CART.size;
  return `
    <div class="tray-inner">
      <span class="tray-count"><strong>${n}</strong> ${n === 1 ? "video" : "videos"} in brief</span>
      <span class="tray-hint">${n ? "ready to save" : "check any video to add it"}</span>
      <span class="spacer"></span>
      <button type="button" class="ghost" id="tray-copy" ${n ? "" : "disabled"}>Copy scripts</button>
      <button type="button" class="btn" id="tray-export" ${n ? "" : "disabled"}
        title="${n ? "Saves into the Briefs tab — flip through videos and scripts there" : "Add at least one video"}">
        Save brief</button>
    </div>`;
}

function refreshTray() {
  const tray = document.getElementById("tray");
  if (!tray) return;
  tray.innerHTML = trayHtml();

  document.getElementById("tray-export")?.addEventListener("click", saveCurrentBrief);
  document.getElementById("tray-copy")?.addEventListener("click", copyScripts);
}

const cartSlot = (key) => Math.max([...CART.keys()].indexOf(key), 0);
function scriptHtml(row) {
  const k = rowKey(row);
  const s = agScriptFor(row, BRIEF_CTX, cartSlot(k), DRAFT_EDITS.get(k));
  return `
    <div class="vscript">${agScriptBodyHtml(s, { ag: "dr", id: k })}
    </div>`;
}

// ---------- Video detail modal ----------
// Shelf cards stay light (title + one stat); everything else lives here.
let SHELF_CTX = null;   // { index: Map(key -> row), relative: fn } from the last renderShelf

function setPicked(key, on) {
  const row = SHELF_CTX?.index.get(key);
  if (!row) return false;
  if (on) {
    CART.set(key, row);
  } else {
    CART.delete(key);
  }
  const card = document.querySelector(`.vcard[data-key="${CSS.escape(key)}"]`);
  if (card) {
    card.classList.toggle("picked", on);
    const cb = card.querySelector(".vcheck");
    if (cb) cb.checked = on;
    const txt = card.querySelector(".vpick-txt");
    if (txt) txt.textContent = on ? "Added" : "Add";
  }
  refreshTray();
  return true;
}

function modalBody(row) {
  const k = rowKey(row);
  const picked = CART.has(k);
  const emb = embedFor(row);
  const er = row.engagement_rate ? parseFloat(row.engagement_rate).toFixed(2) + "%" : "—";
  const idx = SHELF_CTX ? SHELF_CTX.relative(row).toFixed(2) + "×" : "—";
  const href = safeUrl(row.url);
  const stat = (v, l) => `<div class="metric"><div class="m-val">${v}</div><div class="m-lbl">${l}</div></div>`;
  return `
    <div class="modal-grid">
      <div class="modal-player-host">${emb ? frameHtml(row).replace('class="vframe ', 'class="vframe modal-player ') : `<div class="empty">No embed available</div>`}</div>
      <div class="modal-info">
        <p class="modal-title">${escapeHtml(row.title || "(no caption)")}</p>
        <p class="lbl">${escapeHtml(row.creator || "—")} · ${escapeHtml(row.platform || "")} · ${escapeHtml(row.data_source || "")}
          ${href ? ` · <a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">open on platform ↗</a>` : ""}</p>
        <div class="metrics modal-metrics">
          ${stat(compact(views(row)), "Views")}${stat(compact(+row.likes || 0), "Likes")}
          ${stat(compact(+row.comments || 0), "Comments")}${stat(er, "ER")}${stat(idx, "Index")}
        </div>
        <div class="chips">
          ${["format_type", "hook_pattern", "niche_category", "target_audience"]
            .map((d) => row[d] ? `<span class="chip">${escapeHtml(row[d])}</span>` : "").join("")}
        </div>
        ${BRIEF_CTX ? scriptHtml(row) : `<p class="note">Apply client details to generate a tailored script.</p>`}
        <div class="modal-actions">
          <button type="button" class="btn" id="modal-pick">${picked ? "Remove from brief" : "Add to brief"}</button>
          ${BRIEF_CTX ? `<button type="button" class="ghost" id="modal-copy">Copy script</button>` : ""}
        </div>
      </div>
    </div>`;
}

function openModal(key) {
  const row = SHELF_CTX?.index.get(key);
  if (!row) return;
  const modal = document.getElementById("modal");
  document.getElementById("modal-content").innerHTML = modalBody(row);
  modal.hidden = false;
  document.body.classList.add("no-scroll");
  openModalBindings(key, row);
}

function openModalBindings(key, row) {
  const playBtn = document.querySelector("#modal .vplay");
  if (playBtn) playBtn.addEventListener("click", () => {
    playInFrame(document.querySelector("#modal .vframe"), row);
  });
  fillTikTokThumbs([row]);
  const copyBtn = document.getElementById("modal-copy");
  if (copyBtn) copyBtn.addEventListener("click", async () => {
    const s = agScriptFor(row, BRIEF_CTX, cartSlot(key), DRAFT_EDITS.get(key));
    const text = `${s.heading}\n${s.hook ? `Hook: “${s.hook}”\n` : ""}${s.beats.join("\n")}`;
    try { await navigator.clipboard.writeText(text); copyBtn.textContent = "Copied ✓"; } catch {}
  });
  /* LINE EDITS here are drafts (DRAFT_EDITS) until the brief is saved; saveCurrentBrief moves them
     onto the saved items. Only the script redraws, so a playing video keeps playing. */
  const vscript = document.querySelector("#modal .vscript");
  const syncRevert = (on) => {
    const actions = document.querySelector("#modal .modal-actions");
    let btn = actions?.querySelector(".modal-revert");
    if (!on) { btn?.remove(); return; }
    if (!actions || btn) return;
    btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ghost modal-revert";
    btn.textContent = "Revert edits";
    btn.title = "Discard the line edits and show the script as written";
    actions.append(btn);
    armDelete(btn, "Revert edits", () => { DRAFT_EDITS.delete(key); drawScript(); });
  };
  const drawScript = () => {
    if (!vscript || !BRIEF_CTX) return;
    vscript.innerHTML = agScriptBodyHtml(
      agScriptFor(row, BRIEF_CTX, cartSlot(key), DRAFT_EDITS.get(key)), { ag: "dr", id: key });
    wireScript();
    syncRevert(agDraftEdited(DRAFT_EDITS.get(key)));
  };
  const script = () => agScriptFor(row, BRIEF_CTX, cartSlot(key), DRAFT_EDITS.get(key));
  const patchDraft = (part) => DRAFT_EDITS.set(key, { ...(DRAFT_EDITS.get(key) || {}), ...part });
  const wireScript = () => agWireInlineEdit(vscript, () => (BRIEF_CTX ? {
    read: () => script().beats,
    write: (beats) => patchDraft({ beats }),
    readTop: (field) => agTopOf(script(), field),
    writeTop: (field, val) => {
      if (field !== "hook" && field !== "cta") throw new Error("no such line");
      patchDraft({ [field]: agTopStored(script(), field, val) });
    },
    saved: () => { agMarkEdited(vscript.querySelector(".bp-heading")); syncRevert(true); },
    repaint: drawScript,
  } : null));
  wireScript();
  syncRevert(!!BRIEF_CTX && agDraftEdited(DRAFT_EDITS.get(key)));
  const pickBtn = document.getElementById("modal-pick");
  if (pickBtn && !pickBtn.dataset.bound) {
    pickBtn.dataset.bound = "1";
    pickBtn.addEventListener("click", () => {
      // Update in place — re-rendering the body would stop a playing video.
      if (setPicked(key, !CART.has(key))) {
        pickBtn.textContent = CART.has(key) ? "Remove from brief" : "Add to brief";
      }
    });
  }
}

function closeModal() {
  agFlushAll();                                    // AUTOSAVE
  const modal = document.getElementById("modal");
  modal.hidden = true;
  document.getElementById("modal-content").innerHTML = "";  // stops playback
  document.body.classList.remove("no-scroll");
}

function initModal() {
  document.getElementById("modal-close").addEventListener("click", closeModal);
  document.querySelector("#modal .modal-back").addEventListener("click", closeModal);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !document.getElementById("modal").hidden) closeModal();
  });
}

async function renderShelf(niche) {
  const body = document.getElementById("brief-body");
  let pool = niche ? ALL.filter((r) => r.niche_category === niche) : ALL;
  const notes = [];
  if (niche && pool.length < MIN_N_NICHE) {
    notes.push(`Only ${pool.length} videos tagged <strong>${escapeHtml(niche)}</strong> — too few to rank
      reliably, so the shelf draws from the whole database instead. Treat it as directional.`);
    pool = ALL;
  }

  // Comparison group = source × platform: a scraped IG reel is scored against
  // scraped IG reels, not against viral TikToks or UGC campaign posts.
  const srcKey = (r) => (r.data_source || "?") + "|" + (r.platform || "?");
  const bySource = new Map();
  for (const r of pool) {
    // 0 views almost always means "the platform never told us", not "nobody
    // watched it" — yt-dlp returns no view count for Instagram Reels at all, so
    // every creator-submitted Reel lands as 0. Averaging those zeros in
    // collapses the group's median to 0, the `|| 1` fallback below takes over,
    // and any row in that group that DOES carry real views is then scored as
    // its RAW view count: one Reel indexes at ~80,000 while every correctly
    // normalised row sits near 1.00, and it owns the entire shelf. So the
    // median is taken over measured rows only. Unmeasured rows still score 0
    // and rank last, which is the honest answer for "we don't know".
    if (views(r) <= 0) continue;
    const s = srcKey(r);
    if (!bySource.has(s)) bySource.set(s, []);
    bySource.get(s).push(views(r));
  }
  const srcMedian = new Map([...bySource].map(([s, vs]) => [s, median(vs) || 1]));
  const relative = (r) => views(r) / (srcMedian.get(srcKey(r)) || 1);
  // Avatar-aware scoring: performance index × how directly the video speaks
  // to the client's declared target person.
  BRIEF_CTX && (BRIEF_CTX._avatarWords = avatarWords(BRIEF_CTX.avatar));
  const scored = (r) => relative(r) * avatarBoost(r, BRIEF_CTX);
  if (BRIEF_CTX?.avatar || BRIEF_CTX?.audience) {
    notes.push(`Ranking is tilted toward the target avatar${BRIEF_CTX.audience ? ` (<strong>${escapeHtml(BRIEF_CTX.audience)}</strong> tag boosted)` : ""}${BRIEF_CTX._avatarWords?.length ? ` and captions matching: <em>${escapeHtml(BRIEF_CTX._avatarWords.slice(0, 8).join(", "))}</em>` : ""}.`);
  }
  const shelf = buildShelf(pool, scored, 24);

  // Fetch the shelf's real spoken scripts so every card's tailored script can
  // adapt the video's own words rather than fall back to a format template.
  await enrichTranscripts(shelf);
  notes.push("Ranked by repeatable trends: format × hook combos proven across multiple videos "
    + "(median index, one-off viral outliers excluded) — not single lucky uploads.");

  const { plays } = buildPlays(pool);

  body.innerHTML =
    notes.map((n) => `<div class="warn">${n}</div>`).join("") +
    `<div class="add-video">
      <form class="post-form" id="av-form" novalidate>
        <input type="url" id="av-url" placeholder="Add a specific video by link — it joins this brief now, full data follows"
          autocomplete="off" spellcheck="false">
        <button type="submit" class="btn" id="av-add">Add video</button>
      </form>
      <p class="note" id="av-note" aria-live="polite">Not in the database yet? Paste any TikTok / Instagram / Facebook / YouTube link. It's added
        to this brief immediately with what the platform reveals, queued for full ingestion (real metrics, tags,
        verbatim script) on the next pipeline run — the brief upgrades itself when that lands.</p>
    </div>
    <div class="tray" id="tray"></div>
     <div class="shelf">` +
    shelf.map((r) => {
      const k = rowKey(r);
      const checked = CART.has(k);
      return `
      <article class="vcard${checked ? " picked" : ""}" data-key="${escapeHtml(k)}">
        <div class="vface">
          ${frameHtml(r)}
          ${viewsChipHtml(`${compact(views(r))} · ${relative(r).toFixed(1)}×`, "views · index vs its source's median")}
          ${/^Tier [123]$/.test(r.reach_confidence_tier || "") ? `<span class="vchip tier-chip t${r.reach_confidence_tier.slice(-1)}"
            title="Reach confidence: ${escapeHtml(r.reach_confidence_tier)} — this format×hook combo repeats across ${escapeHtml(r.similar_format_count || "?")} videos averaging ${compact(+r.avg_views_of_similar || 0)} views">${escapeHtml(r.reach_confidence_tier)}</span>` : ""}
        </div>
        <div class="vmeta">
          <div class="vtitle" title="${escapeHtml(r.title || "")}">${escapeHtml(r.title || "(no caption)")}</div>
          <div class="vrow vacts">
            <button type="button" class="vdetails" data-key="${escapeHtml(k)}">Details</button>
            <label class="vpick"><input type="checkbox" class="vcheck" ${checked ? "checked" : ""}><span class="vpick-txt">${checked ? "Added" : "Add"}</span></label>
          </div>
        </div>
      </article>`;
    }).join("") + `</div>` +
    `<details class="playbook"><summary>The scoreboard behind this shelf — top format × hook plays</summary>
      <div id="plays-host"></div></details>`;

  // scoreboard inside the details
  renderPlaysInto(document.getElementById("plays-host"), plays, niche, pool);

  SHELF_CTX = { index: new Map(shelf.map((r) => [rowKey(r), r])), relative };

  // Add-by-link: a video not in the database joins the brief NOW with what
  // the platform reveals client-side, and is queued for full pipeline
  // ingestion (metrics, tags, verbatim script). Briefs self-heal once the
  // ingested row exists — see tailoredScript's URL lookup.
  const avForm = document.getElementById("av-form");
  /* Clear-when-fixed, and the help text comes back: the refusal below writes
     into #av-note, which is also where the explanation of this form lives. */
  const avField = document.getElementById("av-url");
  const avHelp = document.getElementById("av-note")?.textContent || "";
  avField?.addEventListener("input", () => {
    if (avField.value.trim() && !ingestibleLink(avField.value)) return;
    if (clearInvalid(avField)) document.getElementById("av-note").textContent = avHelp;
  });
  if (avForm) avForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const avUrl = document.getElementById("av-url");
    const url = normalizeClientUrl(avUrl.value);
    const note = document.getElementById("av-note");
    const btn = document.getElementById("av-add");
    const refuse = (text) => { note.textContent = text; markInvalid(avUrl, "av-note"); avUrl.focus(); if (avUrl.value) avUrl.select(); };
    if (!avUrl.value.trim()) { refuse(`Paste a ${SUPPORTED_LIST} video link first.`); return; }
    if (!url) { refuse(`That isn't a link — paste the address of a ${SUPPORTED_LIST} video.`); return; }
    // Same allowlist as the blueprint form — this path calls queueVideoIngest,
    // so an off-platform link becomes a pipeline job too.
    if (!platformOf(url)) {
      const h = hostOf(url);
      refuse(`Only ${SUPPORTED_LIST} links can be ingested`
        + (h ? ` — that one is from ${h}.` : "."));
      return;
    }
    clearInvalid(avUrl);
    const clean = canonUrl;
    let row = [...SHELF_CTX.index.values()].find((r) => r.url && clean(r.url) === clean(url))
      || ALL.find((r) => r.url && clean(r.url) === clean(url));
    const existed = !!row;
    btn.disabled = true; btn.textContent = "Reading…";
    if (!row) {
      let meta = { caption: "", creator: "", platform: "" };
      try { meta = await fetchPostMeta(url); } catch {}
      row = { video_id: "", url, title: meta.caption || url, creator: meta.creator || "",
              platform: (meta.platform || "").toLowerCase(), views: "", likes: "", comments: "",
              engagement_rate: "", format_type: "", hook_pattern: "",
              niche_category: niche || "", target_audience: "",
              data_source: "Scraped", source_type: "hand_picked", _pending: true };
      queueVideoIngest(url, row.niche_category).catch(() => {});
    }
    const k = rowKey(row);
    SHELF_CTX.index.set(k, row);
    const ok = setPicked(k, true);
    note.textContent = !ok ? "Brief is full — uncheck something first."
      : existed ? "Already in the database — added to the brief with full data."
      : "Added to the brief · queued for full ingestion (real metrics, tags, and the verbatim script land on the next pipeline run).";
    const shelfEl = body.querySelector(".shelf");
    if (ok && shelfEl && !body.querySelector(`.vcard[data-key="${CSS.escape(k)}"]`)) {
      const card = document.createElement("article");
      card.className = "vcard picked";
      card.dataset.key = k;
      card.innerHTML = `<div class="vmeta"><div class="vtitle">${escapeHtml(row.title || url)}</div>
        <div class="vrow"><span class="vstat">${row._pending ? "awaiting ingest" : compact(views(row)) + " views"}</span>
        <label class="vpick"><input type="checkbox" class="vcheck" checked><span class="vpick-txt">Added</span></label></div></div>`;
      shelfEl.prepend(card);
      card.querySelector(".vcheck").addEventListener("change", (ev) => setPicked(k, ev.target.checked));
    }
    btn.disabled = false; btn.textContent = "Add video";
    document.getElementById("av-url").value = "";
  });

  body.querySelectorAll(".vcheck").forEach((cb) => {
    cb.addEventListener("change", () => {
      const key = cb.closest(".vcard").dataset.key;
      if (!setPicked(key, cb.checked)) cb.checked = false;
    });
  });
  body.querySelectorAll(".vdetails").forEach((btn) => {
    btn.addEventListener("click", () => openModal(btn.dataset.key));
  });
  body.querySelectorAll(".vplay").forEach((btn) => {
    btn.addEventListener("click", () => {
      const card = btn.closest(".vcard");
      playInFrame(card.querySelector(".vframe"), SHELF_CTX.index.get(card.dataset.key));
    });
  });
  fillTikTokThumbs(shelf);

  refreshTray();
}

// The old play-card list, now rendered into the collapsible scoreboard.
function renderPlaysInto(host, plays, niche, pool) {
  if (!plays.length) { host.innerHTML = `<div class="empty">Not enough data.</div>`; return; }
  const scope = niche && pool !== ALL ? escapeHtml(niche) : "the whole database";
  host.innerHTML =
    `<p class="note">Scope: ${scope}. Index 1.00 = typical for the video's own source.</p>` +
    `<div class="plays">` + plays.map((p, i) => {
      const conf = confidenceOf(p.n);
      return `
      <article class="play">
        <div class="play-head">
          <div class="rank">${String(i + 1).padStart(2, "0")}</div>
          <div class="minw0">
            <h3 class="play-title">${escapeHtml(p.format)} <span class="x-sep">×</span> ${escapeHtml(p.hook)}</h3>
            <p class="play-why">${fmt(p.n)} videos · <span class="badge ${conf.cls}">${escapeHtml(conf.label)}</span></p>
          </div>
          <div class="metrics">
            <div class="metric"><div class="m-val">${p.index.toFixed(2)}×</div><div class="m-lbl">Index</div></div>
            <div class="metric"><div class="m-val">${compact(p.med)}</div><div class="m-lbl">Median views</div></div>
            <div class="metric"><div class="m-val">${fmt(p.n)}</div><div class="m-lbl">Sample</div></div>
          </div>
        </div>
      </article>`;
    }).join("") + `</div>`;
}

// ---------- Supabase: shared workspace for the team ----------
// Two people, one set of clients. localStorage is per-browser, so a client
// saved on one machine was invisible on the other; this syncs through Postgres
// instead. The publishable key below is public by design — the repo is public
// too — which is only safe because row-level security grants access to signed-in
// users exclusively (see supabase/schema.sql). Anonymous readers get nothing.
const SB_URL = "https://esakjfogplfszievvabi.supabase.co";
const SB_KEY = "sb_publishable_pTFNX2B94PE_DFLL799w4A_4VcH2xTN";
const SB_SESSION_KEY = "lynxr_sb_session";

let SB_TOKEN = null;      // access token for the signed-in user
let SB_EMAIL = null;
let SB_UID = null;        // auth.uid() of the signed-in staff account; used by agSend()
let SYNC_OK = false;      // false => running local-only, and the UI says so
let SB_FEEDBACK_RESET = () => {}; // Installed after feedback state initialization.

function sbSaveSession(sess) {
  SB_FEEDBACK_RESET(sess?.user?.id || null);
  try { localStorage.setItem(SB_SESSION_KEY, JSON.stringify(sess)); } catch {}
}
function sbLoadSession() {
  try { return JSON.parse(localStorage.getItem(SB_SESSION_KEY)); } catch { return null; }
}
function sbClearSession() {
  SB_FEEDBACK_RESET(null);
  try { localStorage.removeItem(SB_SESSION_KEY); } catch {}
}

// One shared in-flight refresh: parallel 401s must not each burn the (single
// use) refresh token — the second refresh would fail and sign everyone out.
let SB_REFRESHING = null;

async function sbFetch(path, opts = {}) {
  // onResponse lets a caller read response HEADERS (sbFetchVideos needs
  // Content-Range for the row count). Pulled out of the init object so it is
  // never handed to fetch().
  const { onResponse, ...init } = opts;
  const attempt = () => fetch(SB_URL + path, {
    ...init,
    headers: {
      apikey: SB_KEY,
      Authorization: `Bearer ${SB_TOKEN || SB_KEY}`,   // re-read on every try
      "Content-Type": "application/json",
      ...(opts.headers || {}),
    },
  });
  let res = await attempt();
  // Access tokens expire after an hour. Mid-session that made every write 401
  // and the badge fell to "local only" — refresh once and retry instead.
  if (res.status === 401 && sbLoadSession()?.refresh_token) {
    try {
      SB_REFRESHING = SB_REFRESHING
        || sbRefresh(sbLoadSession().refresh_token).finally(() => { SB_REFRESHING = null; });
      await SB_REFRESHING;
      res = await attempt();
    } catch { /* refresh failed — fall through to the normal error */ }
  }
  if (onResponse) onResponse(res);
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 160)}`);
  // Writes come back 200/201 with an EMPTY body (PostgREST only returns rows
  // when asked via Prefer: return=representation). res.json() on empty threw,
  // which made every successful save look like a sync failure.
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

/** Sign in with email + password. Returns the session or throws. */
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
  const sess = await res.json();
  SB_TOKEN = sess.access_token;
  SB_EMAIL = sess.user?.email || email;
  SB_UID = sess.user?.id || SB_UID;
  sbSaveSession(sess);
  return sess;
}

/** Refresh an expired token so a returning session does not force a re-login. */
async function sbRefresh(refresh_token) {
  const res = await fetch(`${SB_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { apikey: SB_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token }),
  });
  if (!res.ok) throw new Error("refresh failed");
  const sess = await res.json();
  SB_TOKEN = sess.access_token;
  SB_EMAIL = sess.user?.email || SB_EMAIL;
  SB_UID = sess.user?.id || SB_UID;
  sbSaveSession(sess);
  return sess;
}

/** The full video database, RLS-gated to signed-in users. PostgREST caps a
    response at 1,000 rows and the table holds ~2,640, so page with Range
    headers until a short page arrives. Field names and types mirror the old
    data.enc JSON exactly (engagement_rate stays a string on purpose). */
async function sbFetchVideos() {
  const BASE = "video_id,creator,platform,title,views,likes,comments,engagement_rate,"
    + "format_type,hook_pattern,niche_category,target_audience,data_source,url,"
    + "length_bucket,audio_trend,cta_type,visual_hook,hook_delivery";
  // Signal columns land in Supabase after the code ships — probe once and
  // fall back to the base list so a lagging migration can't blank the site.
  // views_to_followers is deliberately NOT fetched: nothing reads it (the other
  // signal columns all surface in the database table), and it cost ~29 KB
  // gzipped on every cold load. Re-add it here if a view ever needs it.
  const SIGNALS = ",creator_followers,saves,save_ratio,"
    + "reach_confidence_tier,similar_format_count,avg_views_of_similar";
  const PAGE = 1000;

  // One page fetch. `wantCount` asks PostgREST for the exact row total, which
  // comes back on Content-Range as "0-999/9016".
  const page = (fields, from, wantCount) => {
    let total = null;
    return sbFetch(
      `/rest/v1/lynxr_videos?select=${fields}&order=platform.asc,video_id.asc`,
      {
        headers: {
          "Range-Unit": "items", Range: `${from}-${from + PAGE - 1}`,
          ...(wantCount ? { Prefer: "count=exact" } : {}),
        },
        onResponse: (res) => {
          const n = (res.headers.get("Content-Range") || "").split("/")[1];
          if (n && n !== "*") total = Number(n);
        },
      }).then((batch) => ({ batch: batch || [], total }));
  };

  // The first request does three jobs at once: it proves the signal columns
  // exist (they land in Supabase after the code ships, and a lagging migration
  // must not blank the site), fetches page one, and reports the row total.
  // That total is what lets every REMAINING page be asked for concurrently —
  // ~9,000 rows used to arrive over 10 strictly sequential round-trips plus a
  // throwaway probe, and the browser sat on a loader for all of them.
  let FIELDS = BASE + SIGNALS;
  let first;
  try {
    first = await page(FIELDS, 0, true);
  } catch {
    FIELDS = BASE;
    first = await page(FIELDS, 0, true);
  }
  const rows = [...first.batch];

  if (first.total != null) {
    const starts = [];
    for (let from = PAGE; from < first.total; from += PAGE) starts.push(from);
    // Promise.all preserves order, so rows land in exactly the sequence the
    // old sequential walk produced.
    const rest = await Promise.all(starts.map((from) => page(FIELDS, from, false)));
    for (const r of rest) rows.push(...r.batch);
  } else if (first.batch.length === PAGE) {
    // No usable count header — walk sequentially rather than guess.
    for (let from = PAGE; ; from += PAGE) {
      let batch;
      try { batch = (await page(FIELDS, from, false)).batch; }
      catch (ex) {
        // 416 = asked past the last row (count was an exact multiple of PAGE).
        if (String(ex.message).startsWith("416")) break;
        throw ex;
      }
      rows.push(...batch);
      if (batch.length < PAGE) break;
    }
  }
  if (!rows.length) throw new Error("videos table is empty");
  return rows;
}

// ---------- Client sync ----------
// Per-client rows, so edits to different clients never collide. Same-client
// edits resolve by whichever was written last, which is right for two people.
// A reserved lynxr_clients row that is NOT a client: the video-ingest queue.
// The site appends URLs the owner wants in the database; the local pipeline
// (daily task or an interactive session) scrapes, tags, and scripts them.
const INGEST_QUEUE_ID = "ingest-queue";

async function sbPullClients() {
  const rows = await sbFetch("/rest/v1/lynxr_clients?select=id,data,updated_at");
  return rows.filter((r) => r.id !== INGEST_QUEUE_ID && r.id !== TOMBSTONE_ROW_ID && r.id !== SOURCE_EDITS_ROW_ID)
    .map((r) => ({ ...r.data, id: r.id, _remote_updated: r.updated_at }));
}

/** Queue a video URL for full pipeline ingestion (scrape → tag → script). */
async function queueVideoIngest(url, niche) {
  let queue = { urls: [] };
  try {
    const rows = await sbFetch(`/rest/v1/lynxr_clients?id=eq.${INGEST_QUEUE_ID}&select=data`);
    if (rows[0]?.data?.urls) queue = rows[0].data;
  } catch {}
  if (!queue.urls.some((u) => canonUrl(u.url) === canonUrl(url)))
    queue.urls.push({ url, niche: niche || "", requestedAt: new Date().toISOString() });
  await sbFetch("/rest/v1/lynxr_clients", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: INGEST_QUEUE_ID, data: queue, updated_by: SB_EMAIL || "" }),
  });
}

/** Blueprints are link-only, so nothing is uploaded from the browser. This
    stays for cleanup of any legacy entry that still carries a storage path. */
async function sbDeleteFile(bucket, path) {
  await sbFetch(`/storage/v1/object/${bucket}/${path}`, { method: "DELETE" });
}

async function sbPushClient(client) {
  await sbFetch("/rest/v1/lynxr_clients", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: client.id, data: client, updated_by: SB_EMAIL || "" }),
  });
}

// A second reserved row: team-wide deletion tombstones. Local tombstones only
// protect the device that deleted; every OTHER account's cache would happily
// re-push the dead client. The shared set keeps an id dead for the whole team.
const TOMBSTONE_ROW_ID = "deleted-clients";

async function sbSharedTombstones() {
  const rows = await sbFetch(`/rest/v1/lynxr_clients?id=eq.${TOMBSTONE_ROW_ID}&select=data`);
  return new Set(rows[0]?.data?.ids || []);
}

async function pushSharedTombstones(ids) {
  const remote = await sbSharedTombstones().catch(() => new Set());
  const union = new Set([...remote, ...ids]);
  if (union.size === remote.size) return;   // nothing new to record
  await sbFetch("/rest/v1/lynxr_clients", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: TOMBSTONE_ROW_ID, data: { ids: [...union] }, updated_by: SB_EMAIL || "" }),
  });
}

// A third reserved row: staff CORRECTIONS to the pasted-video database (owner, 2026-09-16: "make
// the database tiles editable too", and an edit changes "only what staff see"). lynxr_sources is
// read-only to staff and written by the pipeline with the service key, so a correction can never go
// there: it lives here, staff-only through is_staff(), and is laid over the fetched row at render
// time (srcApplyEdit). A re-tag rewrites lynxr_sources and never touches this row, so a correction
// survives it; Revert deletes the video's entry and the pipeline's values show again.
//   data = { [canonUrl]: { title?, creator?, tags?: { format_type?, hook_pattern?, niche_category?,
//            target_audience?, visual_hook? }, format?: { name?, why_it_works?,
//            beats?: [{ seconds, role }] }, editedAt, editedBy? } }
// Only fields that differ from the pipeline are kept; a field typed back to the pipeline's value is
// dropped, and an entry with nothing left in it is deleted. beats, once corrected, is the whole list.
const SOURCE_EDITS_ROW_ID = "source-edits";

async function sbSourceEdits() {
  const rows = await sbFetch(`/rest/v1/lynxr_clients?id=eq.${SOURCE_EDITS_ROW_ID}&select=data`);
  const d = rows?.[0]?.data;
  return d && typeof d === "object" && !Array.isArray(d) ? d : {};
}

/** Change ONE video's correction and write the row back. The row is read fresh first, as
    pushSharedTombstones does, so a teammate's correction to another video (or to another field of
    this one) made since the page loaded is kept. `change` gets this video's current entry (a copy,
    or null) and returns the new entry, or null to drop it. Resolves to the whole map as written. */
async function pushSourceEdit(canon, change) {
  const next = { ...(await sbSourceEdits()) };
  const cur = change(next[canon] ? JSON.parse(JSON.stringify(next[canon])) : null);
  if (cur) next[canon] = cur;
  else delete next[canon];
  await sbFetch("/rest/v1/lynxr_clients", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: SOURCE_EDITS_ROW_ID, data: next, updated_by: SB_EMAIL || "" }),
  });
  return next;
}

async function sbDeleteClient(id) {
  await sbFetch(`/rest/v1/lynxr_clients?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** Deleted-client tombstones: sync would otherwise resurrect any client whose
    remote row outlives the local delete (offline delete, failed request, or a
    delete issued before the first persist seeded the diff tracker). A
    tombstone keeps the id dead until the remote row is confirmed gone. */
const TOMBSTONES_KEY = "lynxr_deleted_clients";
const loadTombstones = () => {
  try { return new Set(JSON.parse(localStorage.getItem(TOMBSTONES_KEY)) || []); }
  catch { return new Set(); }
};
const saveTombstones = (set) => {
  try { localStorage.setItem(TOMBSTONES_KEY, JSON.stringify([...set])); } catch {}
};

/** The one true way to delete a client: local removal + tombstone + an
    immediate, explicit remote delete (not the persist diff, which only knows
    ids seen since page load). */
function deleteClient(id) {
  if (CM_MODE) return;   // nothing in CM mode offers it; the database would refuse it anyway
  const t = loadTombstones();
  t.add(id);
  saveTombstones(t);
  persistClients(loadClients().filter((c) => c.id !== id));
  sbDeleteClient(id).catch(() => {});          // tombstone re-tries on next sync
  pushSharedTombstones([id]).catch(() => {});  // and the whole team honors it
  // Campaign briefs are staff-only, server-only rows keyed on client_id (no
  // FK) — they never ride the local-storage sync above, so they need their
  // own delete. Formats cascade off the campaign in Postgres.
  sbFetch(`/rest/v1/lynxr_campaigns?client_id=eq.${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
}

/** Merge local and remote, push anything the server has not seen, and adopt
    the result locally. Runs once at startup so a machine that worked offline
    contributes rather than being overwritten. */
async function syncClients() {
  if (!SB_TOKEN) return;
  const remote = await sbPullClients();
  const local = loadClientsLocal();
  // Honor deletions first, TEAM-wide: adopt the shared tombstone set (so a
  // delete on any account sticks on every account), contribute our local
  // tombstones to it, and re-issue the remote delete while the row survives.
  const tombs = loadTombstones();
  try {
    const shared = await sbSharedTombstones();
    if ([...tombs].some((id) => !shared.has(id))) pushSharedTombstones(tombs).catch(() => {});
    for (const id of shared) tombs.add(id);
    saveTombstones(tombs);
  } catch { /* offline — local tombstones still hold on this device */ }
  if (tombs.size) {
    for (const c of remote) {
      if (tombs.has(c.id)) sbDeleteClient(c.id).catch(() => {});
    }
  }
  const byId = new Map(remote.filter((c) => !tombs.has(c.id)).map((c) => [c.id, c]));
  const toPush = [];
  for (const l of local) {
    if (tombs.has(l.id)) continue;
    const r = byId.get(l.id);
    if (!r) { byId.set(l.id, l); toPush.push(l); continue; }
    // Newest write wins. Clock skew between devices is possible but a stale
    // fingerprint never stamps, so only real edits ever compete. Legacy copies
    // without timestamps fall back to whichever side holds more work.
    const lt = l.updatedAt || null;
    const rt = r.updatedAt || r._remote_updated || null;
    let localWins;
    if (lt && rt) localWins = lt > rt;
    else {
      const score = (c) => (c.briefs?.length || 0) * 100 + (c.posts?.length || 0);
      localWins = score(l) > score(r);
    }
    if (localWins) { byId.set(l.id, l); toPush.push(l); }
  }
  for (const c of toPush) await sbPushClient(c);
  const merged = [...byId.values()];
  persistClientsLocal(merged);
  CLIENT_SNAPSHOTS = new Map(merged.map((c) => [c.id, clientFingerprint(c)]));
  // Seed the persist diff tracker so a delete-first session still issues the
  // remote DELETE (it diffs against ids seen at last persist).
  window.__lastClientIds = merged.map((c) => c.id);
  SYNC_OK = true;
  return merged;
}

// "Whatever one account sees, they all see" — without waiting for a reload.
// Re-pull on tab focus and on a slow heartbeat; re-render the clients tab only
// when the data actually changed and the user isn't mid-keystroke in a field
// (a teammate's update must never eat a half-typed form).
let LIVE_SYNC_STARTED = false;
function startLiveSync() {
  if (LIVE_SYNC_STARTED) return;
  LIVE_SYNC_STARTED = true;
  const tick = async () => {
    if (!SB_TOKEN || document.hidden) return;
    const before = JSON.stringify(loadClientsLocal());
    try { await syncClients(); } catch { SYNC_OK = false; }
    updateSyncBadge();
    if (JSON.stringify(loadClientsLocal()) === before) return;
    const briefsShown = !document.getElementById("panel-briefs")?.hidden;
    // agEditInFlight: script lines are contenteditable, which the tag test cannot see, and a
    // changed-but-unsaved line has no focus at all.
    const editing = (document.activeElement
      && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) || agEditInFlight();
    // Campaign briefs hold work that lives only in the page until it is sent:
    // pasted links in the composer, an open brand editor, a format editor. A
    // teammate's client edit must not repaint any of those away.
    if (briefsShown && !editing && !cbUnsavedWork()) renderBriefs();
  };
  setInterval(tick, 90000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
}

function updateSyncBadge() {
  const el = document.getElementById("sync-state");
  if (!el) return;
  el.className = "sync-state " + (SYNC_OK ? "ok" : "bad");
  // Two spans so narrow screens can drop the email but keep the sync signal.
  el.replaceChildren();
  const word = document.createElement("span");
  word.className = "sync-word";
  word.textContent = SYNC_OK ? "● syncing" : "● local only — not syncing";
  el.appendChild(word);
  if (SYNC_OK && SB_EMAIL) {
    const mail = document.createElement("span");
    mail.className = "sync-mail";
    mail.textContent = "· " + SB_EMAIL;
    el.appendChild(mail);
  }
  el.title = SYNC_OK
    ? "Clients are shared with your team through Supabase"
    : "Could not reach Supabase; changes are saved on this device only";
}

// ---------- Clients (local cache, mirrored to Supabase) ----------
// A client folder groups everything for one company: saved briefs plus tracked
// posts with performance check-ins. Legacy flat briefs migrate on first load.
const CLIENTS_KEY = "lynxr_clients";
const LEGACY_BRIEFS_KEY = "lynxr_briefs";

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());

function findOrCreateClient(list, company, ctx, niche) {
  const key = String(company || "Client").trim().toLowerCase();
  let c = list.find((x) => (x.company || "").trim().toLowerCase() === key);
  if (!c) {
    c = { id: newId(), company: company || "Client", ctx: ctx || {}, niche: niche || "",
          createdAt: new Date().toISOString(), briefs: [], posts: [] };
    list.unshift(c);
  } else {
    // MERGE, never replace: the brief editor only knows brand/feats/audience/
    // avatar, so a wholesale assignment would drop anything else already stored
    // on the client (its tracked posts predate the tracking removal).
    if (ctx) c.ctx = { ...c.ctx, ...ctx };
    if (niche) c.niche = niche;
  }
  return c;
}

function loadClientsLocal() {
  let list = [];
  try { list = JSON.parse(localStorage.getItem(CLIENTS_KEY)) || []; } catch {}
  let legacy = [];
  try { legacy = JSON.parse(localStorage.getItem(LEGACY_BRIEFS_KEY)) || []; } catch {}
  if (legacy.length) {
    for (const b of legacy) findOrCreateClient(list, b.company, b.ctx, b.niche).briefs.push(b);
    localStorage.removeItem(LEGACY_BRIEFS_KEY);
    persistClients(list);
  }
  for (const c of list) { c.briefs = c.briefs || []; c.posts = c.posts || []; }
  return list;
}
function persistClientsLocal(list) {
  try { localStorage.setItem(CLIENTS_KEY, JSON.stringify(list)); } catch {}
}

// Every caller still uses loadClients/persistClients; persisting now also
// mirrors to Supabase in the background so the other machine sees it.
// CM mode: the CM's companies from cm_clients(), never the staff cache in localStorage (a shared browser may hold one).
function loadClients() { return CM_MODE ? CM_CLIENTS : loadClientsLocal(); }

/** The raw client list for read-only helpers (brand chips, datalists): the CM's companies in CM mode, else the
    localStorage cache as rostCampaignOptions/rostClientBrands always read it. */
function clientsCacheList() {
  if (CM_MODE) return CM_CLIENTS;
  try { const l = JSON.parse(localStorage.getItem(CLIENTS_KEY)); return Array.isArray(l) ? l : []; }
  catch { return []; }
}

/* THE CLIENT-DETAILS DRAFT (owner, 2026-09-22: "just make it so i can add everything manually
   cause it messed up when i put in the link and refreshed all my text … like the creator side
   where i can just type everything in and save it manually").
   Two things went wrong before: reading a site re-rendered the details form, so anything typed was
   replaced by what the reader found (or by blanks when it failed), and the details only ever
   reached storage as part of a saved brief, so a reload lost them. Now every keystroke in the
   editor is kept here, the form fills from this draft FIRST and from the site read only where the
   draft is empty, and "Save client" writes the client into the Clients tab with no brief at all. */
const CLIENT_DRAFT_KEY = "lynxr_client_draft";
function loadClientDraft() {
  try { return JSON.parse(localStorage.getItem(CLIENT_DRAFT_KEY)) || {}; } catch { return {}; }
}
function saveClientDraft(d) {
  try { localStorage.setItem(CLIENT_DRAFT_KEY, JSON.stringify(d)); } catch { /* private window */ }
}

// One-team semantics: every account is the same workspace, so a device may
// only push what IT changed — re-pushing its whole cached list would overwrite
// teammates' fresh edits with stale copies. Each client carries updatedAt,
// stamped only when its content actually changes on this device; sync then
// resolves conflicts by newest write. `_remote_updated`/`updatedAt` are
// excluded from the fingerprint so stamping itself never reads as a change.
const clientFingerprint = (c) => {
  const { _remote_updated, updatedAt, ...rest } = c;
  return JSON.stringify(rest);
};
let CLIENT_SNAPSHOTS = new Map();   // id -> fingerprint at last sync/push

function persistClients(list) {
  if (CM_MODE) return;   // a CM never writes lynxr_clients (no policy lets them) and never touches the staff cache
  const stamp = new Date().toISOString();
  const tombs = loadTombstones();
  const dirty = [];
  for (const c of list) {
    if (tombs.has(c.id)) continue;
    const fp = clientFingerprint(c);
    if (CLIENT_SNAPSHOTS.get(c.id) !== fp) {
      c.updatedAt = stamp;
      CLIENT_SNAPSHOTS.set(c.id, fp);
      dirty.push(c);
    }
  }
  persistClientsLocal(list);
  if (!SB_TOKEN) return;
  const before = new Set((window.__lastClientIds || []));
  const now = new Set(list.map((c) => c.id));
  window.__lastClientIds = [...now];
  let failed = false;
  Promise.all([
    // A failed push forgets its snapshot so the next persist retries it.
    ...dirty.map((c) => sbPushClient(c).catch(() => { failed = true; CLIENT_SNAPSHOTS.delete(c.id); })),
    ...[...before].filter((id) => !now.has(id)).map((id) => sbDeleteClient(id).catch(() => { failed = true; })),
  ]).then(() => {
    SYNC_OK = !failed;
    updateSyncBadge();
  });
}

/** Save the current cart as a brief inside its client's folder. */
function saveCurrentBrief() {
  if (!CART.size) return;
  const company = BRIEF_CTX?.brand || "Client";
  const niche = document.getElementById("brief-niche")?.value || "";
  const rec = {
    id: newId(), company, ctx: BRIEF_CTX || {}, niche,
    createdAt: new Date().toISOString(),
    // A script edited in the modal keeps its edits: the draft becomes the item's overrides.
    items: [...CART].map(([k, r]) => (DRAFT_EDITS.has(k) ? { ...r, ...agDraftFields(DRAFT_EDITS.get(k)) } : r)),
  };
  const list = loadClients();
  const client = findOrCreateClient(list, company, BRIEF_CTX, niche);
  client.briefs.unshift(rec);
  persistClients(list);

  // Wrap up for the next client: clear cart, reopen the details editor.
  CART = new Map();
  DRAFT_EDITS = new Map();
  closeModal();
  const editor = document.getElementById("client-editor");
  if (editor) {
    editor.classList.remove("collapsed");
    renderShelf(document.getElementById("brief-niche")?.value || "");
  }
  // Land inside the client folder with the new brief on top.
  CLIENT_VIEW = { id: client.id };
  BRIEF_VIEW = null;
  CAMPAIGN_VIEW = null;
  renderBriefs();
  activateTab("tab-briefs");
}

// ---------- Auto-tagging a pasted post ----------
// Paste a link and we fetch the post's real caption + creator from the
// platform's own oEmbed endpoint, then tag it with the same routing rules the
// database tagger uses. Deterministic, so it runs in-page with no API key —
// every field stays editable, since caption-only tagging is inference.

async function fetchPostMeta(url) {
  const p = (url.match(/^https?:\/\/(?:www\.)?([^/]+)/) || [])[1] || "";
  let endpoint = null;
  if (/tiktok\.com/.test(p)) endpoint = "https://www.tiktok.com/oembed?url=" + encodeURIComponent(url);
  else if (/youtube\.com|youtu\.be/.test(p)) endpoint = "https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent(url);
  if (endpoint) {
    const raw = await fetchWithTimeout(endpoint, 15000);
    const d = JSON.parse(raw);
    return {
      caption: d.title || "",
      creator: (d.author_name || d.author_unique_id || "").replace(/^@/, ""),
      thumb: typeof d.thumbnail_url === "string" ? d.thumbnail_url : "",
      platform: /tiktok/.test(p) ? "tiktok" : "youtube",
    };
  }
  // Instagram has no keyless oEmbed — read the page's meta tags.
  const raw = await fetchWithTimeout(
    "https://api.allorigins.win/get?url=" + encodeURIComponent(url), 20000);
  const html = JSON.parse(raw).contents || "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  const meta = (s) => doc.querySelector(s)?.getAttribute("content") || "";
  const og = meta('meta[property="og:title"]') || doc.querySelector("title")?.textContent || "";
  return {
    caption: meta('meta[property="og:description"]') || og,
    creator: (og.match(/^([^\s(]+)/) || [])[1] || "",
    thumb: "",
    platform: /instagram/.test(p) ? "instagram" : "",
  };
}

/** Deterministic tagger mirroring the locked taxonomy's routing rules. */


function scriptsAsText(ctx, items) {
  let out = `${ctx?.brand || "Client"} — Content Brief (${items.length} scripts)\n\n`;
  let i = 0;
  for (const row of items) {
    i += 1;
    const s = agScriptFor(row, ctx, i - 1, DRAFT_EDITS.get(rowKey(row)));   // what the modal shows
    out += `SCRIPT ${i} — ${s.heading}\n${s.hook ? `Hook: “${s.hook}”\n` : ""}`;
    for (const b of s.beats) out += b + "\n";
    out += `Reference: ${row.title || ""}\n${row.creator || "—"} · ${fmt(views(row))} views · ${row.url || ""}\n\n`;
  }
  return out;
}

async function copyScripts() {
  try {
    await navigator.clipboard.writeText(scriptsAsText(BRIEF_CTX, [...CART.values()]));
    const btn = document.getElementById("tray-copy");
    const old = btn.textContent;
    btn.textContent = "Copied ✓";
    setTimeout(() => { btn.textContent = old; }, 1500);
  } catch { /* clipboard denied — saving still works */ }
}


/** Hover a day column to compare predicted vs actual at that point. */

// ---------- Clients tab: folders -> client page -> brief flip-through ----------
let CLIENT_VIEW = null;  // { id } when a client folder is open
let CLIENT_ADD = false;  // true while the Add client view is open (renderClientAdd)
let BRIEF_VIEW = null;   // { id, page, dir } when a brief inside it is open

// Two-step delete used everywhere something is gone forever.
// Two-step delete. Deliberately does NOT use confirm(): browsers suppress
// repeat native dialogs (and return false instantly), which silently turned
// every second click into a cancel. The armed state is the confirmation —
// two distinct clicks, a visible red warning, and a 5s auto-disarm.
function armDelete(btn, label, onConfirm) {
  let timer = null;
  // Remember the button's FACE, not just its label: several of these are a
  // trash icon, and restoring them with textContent replaced the svg with a
  // word — so the first arm-then-disarm left the button reading "Delete"
  // forever. Matches creator.js, which already learned this.
  const face = btn.innerHTML;
  const disarm = () => {
    clearTimeout(timer);
    btn.classList.remove("armed");
    btn.innerHTML = face;
  };
  /* A double-click used to delete outright: the first click armed the button
     and the second landed on the armed one milliseconds later, defeating the
     safeguard with an ordinary slip. Ignore a second press that arrives too
     fast to be considered. */
  let armedAt = 0;
  const SETTLE_MS = 450;
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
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

/** Make a whole card its own open button: click, Enter or Space. Replaces the
    "Open" button that used to sit on each row — the card is a big obvious
    target and the button was redundant beside it. Controls INSIDE the card
    (the trash icon) stop propagation themselves, so they still win. */
function openOnCard(card, onOpen) {
  card.addEventListener("click", (e) => {
    if (e.target.closest("button, a, input, label, select, textarea")) return;
    onOpen();
  });
  card.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.target !== card) return;
    e.preventDefault();
    onOpen();
  });
}

/** The trash face shared by every destructive icon button (creator-app style). */
const TRASH_SVG = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
  ><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>`;

function renderBriefs() {
  agFlushAll();                                    // typing in a line or the format editor is saved before the DOM goes (AUTOSAVE)
  cbOutboxResume();                                // the first render after sign-in sends what an earlier visit left unsaved
  const host = document.getElementById("briefs-host");
  const list = loadClients();

  // Any render that does not land on a campaign view stops its poll timer, so
  // leaving the view (crumb, back, another client) can never leave it running.
  if (!CAMPAIGN_VIEW || !CLIENT_VIEW) cbStopPoll();

  if (CLIENT_VIEW) {
    const client = list.find((c) => c.id === CLIENT_VIEW.id);
    if (client) {
      // Campaign first: BRIEF_VIEW is cleared whenever a campaign is open, so
      // renderApp's arrow-key brief flipper has nothing to act on here.
      if (CAMPAIGN_VIEW) {
        BRIEF_VIEW = null;
        renderCampaignView(host, client, CAMPAIGN_VIEW.id);
        return;
      }
      if (BRIEF_VIEW) {
        const rec = client.briefs.find((b) => b.id === BRIEF_VIEW.id);
        if (rec) { renderBriefViewer(host, rec, client); return; }
        BRIEF_VIEW = null;
      }
      renderClientPage(host, client);
      return;
    }
    CLIENT_VIEW = null;
    CAMPAIGN_VIEW = null;
    cbStopPoll();
  }

  CL_CREW_READ = null;   // no client page drawn: the next one opened re-reads the roster (clientCrewOpened)
  if (CM_MODE) { renderCmHome(host); return; }   // a CM never sees the staff Clients list, Add client or delete
  if (CLIENT_ADD) { renderClientAdd(host); return; }

  // AGENCY GLASS PASS (2026-09-15): each view's heading and content float as one island.
  // Add client (2026-09-28) opens renderClientAdd — the New Client tab's replacement.
  const addBtn = `<button type="button" class="lib-plus" id="cl-add" title="Add a client by typing in their details"
    aria-label="Add client">${CB_ICON.plus}<span class="lib-plus-txt" aria-hidden="true">Add client</span></button>`;
  const openAdd = () => {
    document.getElementById("cl-add").addEventListener("click", () => {
      CLIENT_ADD = true; CLIENT_VIEW = null; BRIEF_VIEW = null; CAMPAIGN_VIEW = null;
      renderBriefs();
      window.scrollTo({ top: 0 });
    });
  };
  if (!list.length) {
    host.innerHTML = `<div class="section"><div class="sec-head"><h2>Clients</h2>${addBtn}</div>
      <div class="empty">${emptyMark("idle")}<p><strong>No clients yet.</strong></p>
        <p>Add your first client — only the company name is required.</p></div></div>`;
    openAdd();
    return;
  }

  host.innerHTML = `<div class="section"><div class="sec-head"><h2>Clients <span class="pill">${list.length}</span></h2>${addBtn}</div>
    <div class="brief-stack">` + list.map((c) => `
      <article class="bcard opens" data-id="${escapeHtml(c.id)}"
        role="button" tabindex="0" aria-label="Open ${escapeHtml(c.company)}">
        <div class="bcard-main">
          <div class="bcard-title">${escapeHtml(c.company)}</div>
          <div class="lbl cl-meta"><span class="cl-niche" title="${escapeHtml(c.niche || "All niches")}">${escapeHtml(c.niche || "All niches")}</span><span class="cl-brief-count" data-cid="${escapeHtml(c.id)}">${cbClientCountText(c)}</span></div>
        </div>
        <button type="button" class="ghost danger icon-only b-del"
          aria-label="Delete this client" title="Delete this client">${TRASH_SVG}</button>
      </article>`).join("") + `</div></div>`;

  host.querySelectorAll(".bcard").forEach((card) => {
    const id = card.dataset.id;
    openOnCard(card, () => { CLIENT_VIEW = { id }; BRIEF_VIEW = null; CAMPAIGN_VIEW = null; renderBriefs(); });
    armDelete(card.querySelector(".b-del"), "Delete", () => {
      deleteClient(id);
      renderBriefs();
    });
  });
  openAdd();
  // The campaign half of the count (CB_COUNTS) is a single cheap query, re-run on every
  // Clients-list render; a cached value already painted synchronously above via
  // cbClientCountText, this only fills in what wasn't known yet or refreshes what was stale.
  // Only the .cl-brief-count spans are touched, never a full re-render, so nothing flickers
  // and no focus is lost — and only while the Clients list is still the current view.
  cbLoadCampaignCounts().then(() => {
    if (CLIENT_VIEW || CLIENT_ADD || CAMPAIGN_VIEW) return;
    const host2 = document.getElementById("briefs-host");
    if (!host2) return;
    const fresh = loadClients();
    host2.querySelectorAll(".cl-brief-count").forEach((span) => {
      const client = fresh.find((cl) => cl.id === span.dataset.cid);
      if (client) span.textContent = cbClientCountText(client);
    });
  });
}

/* ---------- Add client (cofounder, 2026-09-28) ----------
   "Get rid of this 'new client' tab and just have a button on the 'Clients' tab to add a new client
   and write out all the info in there … let me manually add in the information." A view inside the
   Clients tab, opened by the list's Add client button. EVERY field is typed by hand: the company name,
   then exactly the fields Edit brand edits (brandFormHtml — the same form, so the two cannot drift),
   the website being one optional field among them. Nothing is read from the site: the retired tab's
   reader (readClientSite/analyzeSite) is left in this file, unused.
   Typing is kept in the retired tab's draft key on every keystroke, so a reload does not lose it (a
   draft left behind in the old tab is carried over once), and live sync never repaints this view
   (cbUnsavedWork). Cancel discards; the Clients crumb leaves and keeps the draft. */
function clientAddDraft() {
  const d = loadClientDraft();
  const blank = brandContextFromClient({ company: "", ctx: {} });
  if (d.v === 2) return { company: d.company || "", bc: { ...blank, ...(d.bc || {}) } };
  // The retired New Client tab's shape: { brand, niche, audience, feats, stats, habits, goals, problems }.
  return {
    company: d.brand || "",
    bc: { ...blank, name: d.brand || "", niche: d.niche || "", audience: d.audience || "",
      features: String(d.feats || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 8),
      audienceNotes: d.stats || "", habits: d.habits || "", goals: d.goals || "", painPoints: d.problems || "" },
  };
}
function clearClientDraft() {
  try { localStorage.removeItem(CLIENT_DRAFT_KEY); } catch { /* private window */ }
}

function renderClientAdd(host) {
  const draft = clientAddDraft();
  host.innerHTML = `
    <nav class="crumbs" aria-label="Breadcrumb">
      <button type="button" class="crumb-link" id="cla-back">Clients</button>
      <span class="crumb-sep">›</span>
      <span class="crumb-here">New client</span>
    </nav>
    <div class="page-head">
      <div class="minw0">
        <div class="bcard-title">New client</div>
        <div class="lbl">Only the company name is required. Everything can be changed later with Edit brand.</div>
      </div>
    </div>
    <form class="client-details cb-brand-box" id="cl-add-form" novalidate>
      <div class="ce-grid">
        <label class="ce-field ce-wide"><span class="lbl">Company name</span>
          <input type="text" id="cla-company" value="${escapeHtml(draft.company)}" placeholder="e.g. OncourseAI" autocomplete="off"></label>
      </div>
      ${brandFormHtml(draft.bc, "cla")}
      <div class="bp-actions">
        <button type="submit" class="btn" id="cla-save">Save client</button>
        <button type="button" class="ghost" id="cla-cancel">Cancel</button>
      </div>
      <p class="bp-msg cb-msg" id="cla-msg" role="status" aria-live="polite"></p>
    </form>`;

  const form = document.getElementById("cl-add-form");
  const company = document.getElementById("cla-company");
  const msg = document.getElementById("cla-msg");
  cbWireGrow(form);
  let draftT = null;
  const keep = () => saveClientDraft({ v: 2, company: company.value, bc: readBrandForm(form.querySelector(".cb-brand-form")) });
  form.addEventListener("input", () => { clearTimeout(draftT); draftT = setTimeout(keep, 400); });
  form.addEventListener("change", keep);
  company.addEventListener("input", () => {
    if (company.value.trim() && clearInvalid(company)) msg.className = "bp-msg cb-msg";
  });
  const leave = () => { CLIENT_ADD = false; renderBriefs(); window.scrollTo({ top: 0 }); };
  document.getElementById("cla-back").addEventListener("click", () => { clearTimeout(draftT); keep(); leave(); });
  document.getElementById("cla-cancel").addEventListener("click", () => { clearTimeout(draftT); clearClientDraft(); leave(); });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = company.value.trim();
    const refuse = (text) => { cbMsg(msg, text, "bad", true); markInvalid(company, "cla-msg"); company.focus(); };
    if (!name) { refuse("Add a company name first."); return; }
    const list = loadClients();
    const dupe = list.find((c) => (c.company || "").trim().toLowerCase() === name.toLowerCase());
    if (dupe) { refuse(`${dupe.company} is already a client. Open it from the list and use Edit brand to change its details.`); return; }
    const bc = readBrandForm(form.querySelector(".cb-brand-form"));
    if (!bc.name) bc.name = name;
    const c = { id: newId(), company: name, ctx: {}, niche: "", createdAt: new Date().toISOString(), briefs: [], posts: [] };
    cbApplyBrandToClient(c, bc);
    list.unshift(c);
    persistClients(list);
    clearTimeout(draftT);
    clearClientDraft();
    CLIENT_ADD = false; CLIENT_VIEW = { id: c.id }; BRIEF_VIEW = null; CAMPAIGN_VIEW = null;
    renderBriefs();
    window.scrollTo({ top: 0 });
  });
  company.focus();
}

/** Build the next brief straight from the videos ticked in Suggestions.
    This used to hand off to the New Client tab — its site-lookup form, its own
    parallel video shelf and a "0/10 in brief" tray — which made no sense as the
    answer to "+" on a client that already exists and whose videos you had just
    picked. The brief is created here and opened, and the New Client tab goes
    back to being only what it says: onboarding a brand-new client. */
function startNextWeekBrief(client) {
  const items = [...SUGGEST_PICKS.values()];
  if (!items.length) {
    // Nothing ticked: send them to the thing they need to do first rather than
    // creating an empty brief or navigating away.
    const box = document.querySelector(".suggest-box");
    if (box) {
      box.scrollIntoView({ behavior: "smooth", block: "start" });
      sugHint("Tick the videos you want, then hit + again \u2014 they go straight into the brief.");
    }
    return;
  }
  const list = loadClients();
  const c = list.find((x) => x.id === client.id);
  if (!c) return;
  const rec = {
    id: newId(), company: c.company, ctx: c.ctx || {}, niche: c.niche || "",
    createdAt: new Date().toISOString(), items,
  };
  c.briefs.unshift(rec);
  persistClients(list);
  SUGGEST_PICKS = new Map();
  SUGGEST_SHOWN_FOR = null;          // rescore: briefed videos drop out
  SUGGEST_CACHE = null;
  BRIEF_VIEW = { id: rec.id, expanded: null };
  renderBriefs();
}

/** Transient note above the suggestions grid. Uses the `hidden` attribute
    rather than a CSS collapse — see the .sug-hint rules for why. */
let SUG_HINT_T = null;
function sugHint(text) {
  const box = document.querySelector(".suggest-box");
  const grid = box && box.querySelector(".suggest-grid");
  if (!grid) return;
  let el = box.querySelector(".sug-hint");
  if (!el) {
    el = document.createElement("p");
    el.className = "sug-hint";
    grid.before(el);
  }
  el.textContent = text;
  // Re-trigger the shake even when the hint is already up: removing the node
  // from layout and forcing a reflow is what restarts a CSS animation.
  el.hidden = true;
  void el.offsetWidth;
  el.hidden = false;
  clearTimeout(SUG_HINT_T);
  // ~14 words at a slow 3.5 words/sec, plus a beat to notice it moved.
  // Re-queries rather than closing over `el`: any re-render of the client page
  // swaps the node out, and the captured one would then be detached — the
  // timer would fire against nothing and the visible hint would never leave.
  SUG_HINT_T = setTimeout(() => {
    document.querySelectorAll(".sug-hint").forEach((n) => { n.hidden = true; });
  }, 7000);
}


/** Collapsed avatar card for the client page — there when needed, out of the
    way when not. Renders nothing if no avatar was ever set. */
/** Everything recorded about a client, behind the header's Details button.
    Replaces the old avatar-only box: the avatar was the only field you could
    see on this page, while the niche, audience and features that actually
    drive the suggestion ranking were invisible unless you opened a brief. */
function clientDetailsHtml(client) {
  const ctx = client.ctx || {};
  const parts = ctx.avatarParts || (ctx.avatar ? { stats: ctx.avatar } : null);
  const row = (label, val) => val
    ? `<div class="sug-drow"><span class="sug-dk">${label}</span><span class="sug-dv">${escapeHtml(String(val))}</span></div>` : "";
  // Brand-context fields typed by staff in the Edit brand form (campaign
  // briefs). Content, so .cb-bval keeps their casing; the rows above predate
  // it and are left as they were.
  const brow = (label, val) => val
    ? `<div class="sug-drow"><span class="sug-dk">${label}</span><span class="sug-dv cb-bval">${escapeHtml(String(val))}</span></div>` : "";
  const avatar = [
    ["Core statistics", parts?.stats], ["Daily habits", parts?.habits],
    ["Deep personal goals", parts?.goals], ["Major problems", parts?.problems],
  ].filter(([, v]) => v);
  return `<div class="client-details" id="cl-details-box" hidden>
    <div class="cd-facts">
      ${row("company", client.company)}
      ${row("niche", client.niche)}
      ${row("audience", ctx.audience)}
      ${row("brand", ctx.brand)}
      ${row("features", (ctx.feats || []).join(", "))}
      ${brow("description", ctx.description)}
      ${brow("tone", ctx.tone)}
      ${brow("site", ctx.site)}
      ${row("briefs", client.briefs.length)}
      ${SHOW_BLUEPRINTS ? row("blueprints", (client.blueprints || []).length) : ""}
      ${row("added", (client.createdAt || "").slice(0, 10))}
    </div>
    ${avatar.length ? `<div class="avatar-grid">${avatar.map(([label, text]) => `
      <div><div class="av-label">${escapeHtml(label)}</div>
        <div class="av-text">${escapeHtml(text)}</div></div>`).join("")}
    </div>` : ""}
  </div>`;
}

/** Per-client raw-video blueprints: upload a video file → the next pipeline
    pass transcribes it locally (Whisper, no API cost, nothing leaves the
    owner's machine) → the exact spoken script with timed beats renders here.
    The upload goes to the private lynxr-blueprints bucket; the entry in the
    client record carries status queued → done/error and self-heals via sync. */
/** A finished blueprint shaped as a database row, so realScript renders the
    IDENTICAL recreation blueprint database videos get — verbatim beats with
    per-beat shot cues, or a shot-by-shot plan for silent videos. */
function bpAsRow(b) {
  return {
    transcript_segments: JSON.stringify(b.script?.segments || []),
    visual_cues: JSON.stringify(b.shots || []),
    transcript: b.script?.text || (b.script?.segments || []).map((s) => s[2]).join(" "),
    hook_spoken: b.script?.hook || "",
    format_type: b.tags?.format_type || "",
  };
}

/** "just now" / "12 min ago" / "3h ago" / a date — a queued entry's age is the
    useful fact (how long until the pipeline picks it up), not its calendar day. */
function agoLabel(iso) {
  const t = new Date(iso || 0).getTime();
  if (!t) return "";
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.floor(m / 60)}h ago`;
  return String(iso).slice(0, 10);
}

/* The same four platforms the creator app accepts, matched the same way — see
   the long note over PLATFORMS in creator.js. Blueprints go through
   process_blueprints.py, which downloads and transcribes exactly like the
   creator pipeline, so an off-platform link costs the same and fails the same.
   Kept as a copy rather than shared: these two files load on different pages
   and have never imported each other. Change one, change the other. */
const PLATFORMS = [
  ["TikTok",    ["tiktok.com"]],
  ["Instagram", ["instagram.com"]],
  // Facebook and YouTube are off — same cut as creator.js, same date, same
  // reason; see the comment there. Old rows keep their labels.
];
const SUPPORTED_LIST = "TikTok or Instagram";
const hostOf = (raw) => {
  try {
    const s = String(raw || "").trim();
    return new URL(s.includes("://") ? s : "https://" + s).hostname
      .toLowerCase().replace(/^www\./, "");
  } catch { return ""; }
};
function platformOf(raw) {
  const host = hostOf(raw);
  if (!host) return null;
  for (const [label, domains] of PLATFORMS) {
    if (domains.some((d) => host === d || host.endsWith("." + d))) return label;
  }
  return null;
}
// "Link" still has to exist: the 9,016-row database and every blueprint saved
// before this gate carry whatever they carried, and thumbFor() keys off it.
const platformLabel = (u) => platformOf(u) || "Link";

/** A blueprint shaped just enough for thumbFor(), which keys off platform+url. */
const bpThumbRow = (b) => ({
  url: String(b.url || ""),
  platform: platformLabel(String(b.url || "")).toLowerCase(),
  video_id: "",
});

/** Cover art for a blueprint row.
    YouTube resolves straight off the URL and TikTok arrives via oEmbed, both
    already allowed by the agency CSP's img-src. INSTAGRAM CANNOT: it publishes
    no keyless thumbnail, and its CDN is not in img-src either — so those rows
    get the same labelled placeholder the shelf uses rather than a broken image.
    Fixing that for real means the pipeline storing a cover (it already samples
    frames for the shot list) plus a CSP entry. */
function bpThumbHtml(b) {
  const row = bpThumbRow(b);
  const thumb = thumbFor(row);
  const pending = !thumb && row.platform === "tiktok";
  const inner = thumb ? `<img class="vthumb" src="${escapeHtml(thumb)}" alt="" loading="lazy">`
    : pending ? `<span class="vthumb-pending"></span>`
    : `<span class="vthumb-none">${escapeHtml(platformLabel(row.url).slice(0, 2))}</span>`;
  // Clicking the frame opens the original post, same as the ↗ at the end of the
  // row — the thumbnail is the bigger target and is what looks like the video.
  // The ELEMENT STAYS `.bp-thumb`, an anchor instead of a span, so every layout
  // rule keeps applying and `[data-url] .vthumb-pending` still finds its slot
  // when a cover arrives late. Uploads have no url and stay a plain span.
  // An UPLOAD has no url, and safeUrl("") is not empty — it resolves against
  // location.origin and returns the current page — so the emptiness has to be
  // tested before safeUrl, not after, or every upload row would link to the app.
  const href = row.url ? safeUrl(row.url) : "";
  const tag = href
    ? `a class="bp-thumb" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"
         aria-label="Open the original post"`
    : `span class="bp-thumb"`;
  return `<${tag} data-url="${escapeHtml(row.url)}">${inner}</${href ? "a" : "span"}>`;
}

/** One beat, split into the three things a creator actually needs:
      SAY   — the verbatim words (Whisper segments)
      DO    — the direction for that moment (shot list `visual`)
      SHOW  — the text on screen (shot list `onscreen_text`)
    realScript emits these fused into one string — "[0–2s] words\n   ON SCREEN:
    direction — text: “overlay”" — because database rows render it as prose.
    Blueprints get the same beats (identical grouping and nearest-shot matching,
    by construction) but pulled apart into labelled rows. `silent` marks a
    no-speech video, where the whole beat is direction and nothing is said. */
/* AGENCY SCRIPT LOOK (owner, 2026-09-15: "for both creator and agency make the scripts look
   like this revamp one", then "make the agency mobile scripts match too"). Beats render in the
   creator app's own markup (creator.js beatRow, and its Original scripts view for timed ones),
   so the creator's script rules paint them: app.css appends an agency selector to each of those
   rules rather than restating a value here. AG_TIMED is the creator's timed beat markup as it
   landed. RENDER ONLY: same data, same words, same handlers. */
const AG_TIMED = { ol: "bp-beats bp-orig", li: "bp-beat", time: "bp-time", trailing: true };
/** One beat card. rows = [[label, kind, value], …], kind is "say" | "do" | "show" | "onscreen";
 *  an empty value drops its row, and a beat with no rows renders nothing. DO, SHOW and ON SCREEN
 *  dim in a spoken script, the way creator.js dims them; a silent script dims nothing, because
 *  there the direction IS the script. The time goes last in the first row (or first, if the
 *  creator's landed grid leads with it), so a second row leaves that grid cell empty. */
function agBeatHtml(t, rows, spoken, timed, edit, orig = null, tail = "") {
  /* EDITABLE IN PLACE (owner, 2026-09-16), creator.js beatRow's model: with `edit` ({ ag, id, mode,
     i }) the value span IS the input. data-ag / data-agid say which script it belongs to, data-agmode
     how its stored beat is parsed, data-beat and data-field which part of which beat; agWireInlineEdit
     does the rest. ON SCREEN is the campaign beat's `show` field. Without `edit` it is read-only. */
  const pairs = rows.filter((r) => r[2]).map(([label, kind, value]) => {
    const attrs = !edit ? "" :
      ` contenteditable="plaintext-only" role="textbox" tabindex="0" spellcheck="false"` +
      ` aria-label="${label.toLowerCase()}, beat ${edit.i + 1}" data-edit="beat" data-ag="${edit.ag}"` +
      ` data-agid="${escapeHtml(edit.id)}" data-agmode="${edit.mode}" data-beat="${edit.i}"` +
      ` data-field="${kind === "onscreen" ? "show" : kind}"`;
    return `<span class="bp-lbl bp-lbl-${kind}">${label}</span>` +
      `<span class="bp-val bp-${kind}${spoken && kind !== "say" ? " bp-dim" : ""}"${attrs}>${escapeHtml(value)}</span>`;
  });
  if (!pairs.length) return "";
  const os = orig ? ` data-os="${orig.s}" data-oe="${orig.e}"` : "";
  const chip = orig ? `<button type="button" class="cb-origt" data-os="${orig.s}" data-oe="${orig.e}"`
    + ` aria-label="Play the original from ${cbClock(orig.s)} to ${cbClock(orig.e)}"`
    + ` title="Play this moment of the original (${cbClock(orig.s)}–${cbClock(orig.e)})">`
    + `${CB_PLAY_SVG}<span>orig ${cbClock(orig.s)}</span></button>` : "";
  if (!timed) return `<li class="bp-beat"${os}>${pairs.join("")}${chip}${tail}</li>`;
  const time = t ? `<span class="${AG_TIMED.time}">${escapeHtml(t)}</span>` : "";
  const first = AG_TIMED.trailing ? pairs[0] + time : time + pairs[0];
  return `<li class="${AG_TIMED.li}"${os}>${first}${chip}${pairs.slice(1).join("")}${tail}</li>`;
}
/** The list: the creator's timed list when the beats carry times, its brand-script list when not. */
function agBeatsHtml(items, timed) {
  return items ? `<ol class="${timed ? AG_TIMED.ol : "bp-beats bp-notime"}">${items}</ol>` : "";
}
/** A tailored script (brief viewer, video modal) in the creator's order: the hook card, the
 *  heading, the beats. A real script parses like a blueprint (spoken words plus ON SCREEN
 *  notes; a shot-by-shot plan is silent). A pattern template's beats are directions, so each
 *  is one DO row — they are instructions, not lines to read out. */
/** How a tailored script's beat strings parse: a real script is spoken or silent (bpBeatHtml), a
 *  pattern template's beats are one DO line each. */
function agScriptMode(s) {
  return !s.real ? "template" : /shot-by-shot plan/.test(s.heading) ? "silent" : "spoken";
}
/** A row's script as it shows: tailoredScript, with the saved line edits (row.editedBeats,
 *  editedHook, editedCta) or an unsaved brief's draft ({ beats, hook, cta }) laid over it. An edited
 *  hook or CTA may be "" (cleared, so not drawn), which is why those test != null. Copy and export
 *  read this as well, so they hand over what is on the screen, not the version underneath. */
function agScriptFor(row, ctx, slot, draft) {
  const s = tailoredScript(row, ctx, slot);
  const e = draft || { beats: row.editedBeats, hook: row.editedHook };
  // NO CTA IN A BRIEF (owner, 2026-11-05: "you can completely remove the CTA"): one typed into an older brief
  // (editedCta) is kept in the record and no longer drawn, copied, exported or sent.
  const out = { ...s, cta: "" };
  if (e.beats) out.beats = e.beats;
  if (e.hook != null) out.hook = e.hook;
  if (e.beats || e.hook != null) out.edited = true;
  return out;
}
/** Does a brief item, or a modal draft, carry any line edit? */
const agItemEdited = (it) => !!it && (!!it.editedBeats || it.editedHook != null);
const agDraftEdited = (d) => !!d && (!!d.beats || d.hook != null);
/** A tailored CTA is stored with its label ("[last 3s] CTA: …"); only the words after it are the
 *  line, so the label is never typed over. [label, words]. */
function agCtaParts(cta) {
  const m = /^(\[[^\]]*\]\s*CTA:\s*)([\s\S]*)$/.exec(String(cta ?? ""));
  return m ? [m[1], m[2]] : ["", String(cta ?? "")];
}
/** A tailored script's hook or CTA as its line shows it (the CTA without its label); null for any
 *  other field (a tailored script has no caption). */
function agTopOf(s, field) {
  return field === "hook" ? String(s.hook ?? "") : field === "cta" ? agCtaParts(s.cta)[1] : null;
}
/** What to store for an edited hook or CTA line: a CTA keeps the label it had; cleared is "". */
function agTopStored(s, field, val) {
  return field === "cta" && val ? agCtaParts(s.cta)[0] + val : val;
}
/** A hook, CTA or caption value as its own in-place line: creator.js's data-edit="top" span.
 *  `edit` is { ag, id }; without it the value is plain text, as before. A caption keeps its line
 *  breaks (.ag-caption, aria-multiline).
 *  quoted: the value is shown in curly quotes. Read-only, they stay literal text; editable, app.css
 *  draws them inside the span (.ag-quoted), because the edit stripe sits 7px left of the words, and
 *  that is exactly where a literal opening quote is: the stripe and the field's wash covered it.
 *  afterLabel: the span follows a label on the same line (a tailored CTA's "[last 3s] CTA:"), so
 *  its left padding is the gap (.ag-after-label) instead of reaching back over the label's colon. */
function agTopHtml(value, field, edit, {
  quoted = false, afterLabel = false, multiline = field === "caption", label = field, cls = "", inputmode = "",
} = {}) {
  if (!edit) return quoted ? `“${escapeHtml(value)}”` : escapeHtml(value);
  return `<span class="bp-val${field === "hook" ? " bp-hookval" : ""}${field === "caption" ? " ag-caption" : ""}` +
    `${quoted ? " ag-quoted" : ""}${afterLabel ? " ag-after-label" : ""}${cls ? " " + cls : ""}"` +
    ` contenteditable="plaintext-only" role="textbox" tabindex="0" spellcheck="false"` +
    `${multiline ? ` aria-multiline="true"` : ""}${inputmode ? ` inputmode="${inputmode}"` : ""}` +
    ` aria-label="${escapeHtml(label)}" data-edit="top" data-ag="${edit.ag}"` +
    ` data-agid="${escapeHtml(edit.id)}" data-field="${escapeHtml(field)}">${escapeHtml(value ?? "")}</span>`;
}
/** One stored beat string as a line card; `edit` makes its lines editable (see agBeatHtml). */
function agBeatLineHtml(bt, mode, edit) {
  if (mode !== "template") return bpBeatHtml(bt, mode === "silent", edit);
  const p = agBeatParse(bt, mode);
  return agBeatHtml(p.t, [["DO", "do", p.do?.v]], false, true, edit);
}
function agScriptBodyHtml(s, edit) {
  const mode = agScriptMode(s);
  const beats = s.beats.map((bt, i) => agBeatLineHtml(bt, mode, edit ? { ...edit, mode, i } : null)).join("");
  const [ctaLbl, ctaWords] = agCtaParts(s.cta);
  return `
      ${s.hook ? `<div class="bp-hook"><span class="bp-hook-lbl">Hook</span>${agTopHtml(s.hook, "hook", edit, { quoted: true })}</div>` : ""}
      <div class="bp-heading">Tailored script — ${escapeHtml(s.heading)}${s.edited ? ` <span class="chip">edited</span>` : ""}</div>
      ${agBeatsHtml(beats, true)}
      ${s.cta ? `<p class="vs-beat vs-cta">${!edit ? escapeHtml(s.cta)
        : escapeHtml(ctaLbl.trimEnd()) + agTopHtml(ctaWords, "cta", edit, { afterLabel: !!ctaLbl })}</p>` : ""}`;
}
/* EVERY LINE IS SHOWN (owner, 2026-09-16: "show the repeated do lines too and make them editable",
   then "make the agency show lines editable too"). A DO or SHOW that repeated the beat before used to
   be blanked (~6 frames are sampled per video, so neighbouring beats often share a shot); a blanked
   line had nothing to click, so that beat could not be edited in place. Nothing collapses now. */
function bpBeatHtml(bt, silent, edit) {
  const p = agBeatParse(bt, silent ? "silent" : "spoken");
  return agBeatHtml(p.t, [["SAY", "say", p.say?.v], ["DO", "do", p.do?.v], ["SHOW", "show", p.show?.v]],
    p.bare || !silent, true, edit);
}

/** THE ONE PARSER for a stored beat string, and it keeps POSITIONS, so an in-place edit can replace
 *  one line's characters and leave every other byte of the string exactly as the pipeline (or the
 *  pencil editor) wrote it. The shapes, from realScript and tailoredScript:
 *    spoken   "[0–3s] words" + optional "\n   ON SCREEN: direction" + optional " — text: “overlay”"
 *    silent   "[4s] direction" + optional " — on-screen text: “overlay”" (the words, if any, are
 *             before an ON SCREEN line exactly as in spoken)
 *    template "[0–2s] direction" — one DO line, the whole text after the time
 *    no "[time]" at all (typed in the pencil editor): the whole string is one SAY line, or one DO
 *             line in a template.
 *  Returns { str, t, bare, say, do, show }; each line is null or { v, s, e, cs, ce }: v is what is
 *  shown and str.slice(s, e) === v; [cs, ce) is the whole clause, separator included, which is what
 *  goes when that line is cleared. The regexes are the ones bpBeatHtml always used, so what renders
 *  is unchanged. */
function agBeatParse(bt, mode) {
  const str = String(bt);
  const out = { str, t: "", bare: false, say: null, do: null, show: null };
  const lead = (x) => x.length - x.trimStart().length;
  const line = (s, v, cs = s, ce = s + v.length) => (v ? { v, s, e: s + v.length, cs, ce } : null);
  const m = /^\[([^\]]+)\]\s*([\s\S]*)$/.exec(str);
  if (!m) {
    out.bare = true;
    out[mode === "template" ? "do" : "say"] = line(0, str);
    return out;
  }
  out.t = m[1];
  const r0 = str.length - m[2].length;
  let restS = r0 + lead(m[2]);
  let rest = m[2].trim();
  if (mode === "template") { out.do = line(restS, rest); return out; }

  // Peel the on-screen overlay off the end: — text: “X”  /  — on-screen text: “X”. Only the words
  // between the quote marks are the line; the dash, the label and the quote marks stay put.
  const om = /[—–-]\s*(?:on[- ]screen\s+)?text:\s*[“"]([\s\S]*?)[”"]\s*$/di.exec(rest);
  if (om) {
    const [gs, ge] = om.indices[1];
    const raw = rest.slice(gs, ge);
    const head = rest.slice(0, om.index);
    out.show = line(restS + gs + lead(raw), raw.trim(), restS + head.trimEnd().length, restS + rest.length);
    restS += lead(head);
    rest = head.trim();
  }

  // Then separate the spoken words from the direction.
  const dm = /\n\s*ON SCREEN:\s*([\s\S]*)$/di.exec(rest);
  if (dm) {
    const [gs, ge] = dm.indices[1];
    const raw = rest.slice(gs, ge);
    const head = rest.slice(0, dm.index);
    out.do = line(restS + gs + lead(raw), raw.trim(), restS + dm.index, restS + rest.length);
    out.say = line(restS + lead(head), head.trim());
  } else {
    out[mode === "silent" ? "do" : "say"] = line(restS, rest);
  }
  return out;
}

/** The beat string with one line replaced by `val`, every other byte unchanged. Returns "" when
 *  that empties the whole beat (the beat is deleted, the pencil editor's rule), and null when the
 *  result would not parse back to exactly these lines (a SAY cleared out from above an ON SCREEN
 *  line, a value that itself looks like "— text: “…”", …): that edit is refused rather than
 *  guessed at, and the pencil editor stays the way to restructure a beat. */
function agBeatSplice(bt, mode, field, val) {
  const p = agBeatParse(bt, mode);
  const cur = p[field];
  if (!cur) return null;
  const want = { say: p.say?.v || "", do: p.do?.v || "", show: p.show?.v || "", [field]: val };
  const same = (s) => {
    const q = agBeatParse(s, mode);
    return q.t === p.t && q.bare === p.bare && ["say", "do", "show"].every((k) => (q[k]?.v || "") === want[k]);
  };
  const str = p.str;
  if (val) {
    const s = str.slice(0, cur.s) + val + str.slice(cur.e);
    return same(s) ? s : null;
  }
  if (!want.say && !want.do && !want.show) return "";
  for (const [a, b] of [[cur.cs, cur.ce], [cur.s, cur.e]]) {
    const s = str.slice(0, a) + str.slice(b);
    if (same(s)) return s;
  }
  return null;
}

const agNorm = (v) => (v || "").replace(/\s+/g, " ").trim();
const agText = (v) => String(v ?? "").replace(/\r\n?/g, "\n");   // a caption: exact, bar CRLF
/** Is a script line being typed in, or typed in and not saved yet, under `root`? A repaint then would take the caret
 *  (or words a refused or failing save is still holding) away, so every repaint guard asks (creator.js editInFlight). */
function agEditInFlight(root = document) {
  const a = document.activeElement;
  return !!(a && a.isContentEditable && root.contains(a)) || !!root.querySelector("[data-edit].is-dirty");
}
/** Put "edited" beside a heading once, when the first line edit lands (no repaint does it). */
function agMarkEdited(heading) {
  if (!heading || [...heading.querySelectorAll(".chip")].some((c) => c.textContent === "edited")) return;
  const chip = document.createElement("span");
  chip.className = "chip";
  chip.textContent = "edited";
  heading.append(" ", chip);
}
/** A note under the script being edited: a refused or failed save. Cleared by the next save or undo. */
function agLineMsg(el, text) {
  // under the beat list, the hook card, or the CTA / caption paragraph the line sits in
  const list = el.closest("ol.bp-beats, .bp-hook, .src-tags, ol.src-beats") || el.parentElement;
  if (!list) return;
  let m = list.nextElementSibling;
  if (!text) { if (m?.classList.contains("ag-edit-msg")) m.remove(); return; }
  if (!m?.classList.contains("ag-edit-msg")) {
    m = document.createElement("p");
    m.className = "bp-msg ag-edit-msg show bad";
    m.setAttribute("role", "status");
    list.after(m);
  }
  m.textContent = text;
}

/** Scroll a line being edited clear of the sticky header and of whatever covers the bottom of the
 *  screen: on a phone the on-screen keyboard shrinks the visual viewport, and the line typed into
 *  must stay above it. Runs on focus and whenever the visual viewport resizes (the keyboard opening).
 *  Does nothing when the line is already in view. */
function agKeepInView(el) {
  if (!el?.isConnected) return;
  const vv = window.visualViewport;
  const r = el.getBoundingClientRect();
  // Where the header's bottom edge sits when it is SHOWN, not where it is drawn right now: it hides on the
  // way down and returns on the way up (agBarHide), and scrolling a line up into view is a way up.
  const hd = document.querySelector("#app > header");
  const head = hd ? (parseFloat(getComputedStyle(hd).top) || 0) + hd.offsetHeight : 0;
  const top = Math.max(vv ? vv.offsetTop : 0, head) + 8;
  const bottom = (vv ? vv.offsetTop + vv.height : innerHeight) - 12;
  if (r.bottom > bottom) window.scrollBy(0, Math.min(r.bottom - bottom, r.top - top));
  else if (r.top < top) window.scrollBy(0, r.top - top);
}
{
  // the visual viewport is what a phone keyboard shrinks; a window resize is the fallback for
  // browsers that resize the layout viewport instead (and does no harm where both fire)
  const keep = () => {
    const a = document.activeElement;
    if (a?.isContentEditable && a.dataset.edit) requestAnimationFrame(() => agKeepInView(a));
  };
  window.visualViewport?.addEventListener("resize", keep);
  window.addEventListener("resize", keep);
}

/* AGENCY SCRIPT LINES, EDITED IN PLACE AND SAVED AS THEY ARE TYPED.
   Owner, 2026-09-16: "make the do lines for any script on any side of lynxr be editable the same way" — the value span
   is the input, paste is plain text. Owner, 2026-11-02: "get rid of the check line, and just when they edit it, it
   saves automatically" (a CM rewrote a whole script, never pressed the tick, and lost it; plan
   ~/.claude/plans/autosave-edits.md). The tick-and-cross row under a changed line is gone.
   SAVING. A line saves itself AG_AUTOSAVE_MS after the last keystroke (and at least every AG_AUTOSAVE_MAX_MS while
   typing goes on), at once when it loses focus, and when agFlushAll() runs (a view change, the tab going away). Enter
   and Escape both leave the line, so both save; Shift+Enter in a multi-line field is a line break. There is no
   per-line discard: the way back is the browser's undo while the caret is in the line, and the script's own revert /
   restore controls.
   NEVER ONLY ON SCREEN. Every keystroke is copied to localStorage (a line draft) until that line's save lands; a tab
   that dies mid-sentence gets the words back the next time the line is drawn — only while the line still reads what it
   read before the edit (`was`), so a draft can never land on a different beat.
   NOTHING IS REWRITTEN UNDER THE CARET. A save never sets textContent while the line has focus (that moves the caret to
   the start and strips the space just typed); the tidied text goes back once the line is left.
   A line with typing not saved yet carries .is-dirty, which every repaint guard reads (agEditInFlight). A beat whose
   every line is cleared is removed only once its line is left, and never when store.protect(i) says why not.
   Storage is per surface. `store(el)` returns the script a line belongs to:
     { read() -> the current beats (strings; {t, say, do, show} objects when data-agmode is "fields"),
       write(beats, burst) -> saves the whole list (may be async, may throw; burst = a Set kept from focus to blur),
       readTop(field) / writeTop(field, value) -> one hook / cta / caption / … value ("" = cleared; may hand back the
       value as stored), saved(field), repaint(), pencil, failText(ex), check(field, value) -> a sentence when the value
       cannot be saved on that line, protect(i) -> a sentence when beat i must not be removed by clearing it,
       status(state) -> paints the surface's quiet save status ("saving" | "failed" | "stopped") }
   A string beat is changed through agBeatSplice, so only the edited line's characters move. Before writing, the line's
   stored value must still be `was`; if a sync or another tab changed it, the save is refused and the script redrawn,
   and the message quotes what was typed, so nothing is lost. */
function agWireInlineEdit(root, store) {
  if (!root) return;
  const multi = (el) => el.getAttribute("aria-multiline") === "true";
  const valOf = (el, v) => (multi(el) ? agText(v) : agNorm(v));
  const keyOf = (el) => `lynxr_line_draft:${agUid()}:${el.dataset.ag}:${el.dataset.agid}:${el.dataset.edit}:${el.dataset.field}:${el.dataset.beat ?? ""}`;
  const dropDraft = (el) => { try { localStorage.removeItem(keyOf(el)); } catch { /* private window */ } };
  const putDraft = (el) => {
    try { localStorage.setItem(keyOf(el), JSON.stringify({ was: el.dataset.was, text: el.textContent, at: new Date().toISOString() })); }
    catch { /* private window or full storage: the save still runs */ }
  };
  const clean = (el) => {                                   // nothing of this line is outstanding
    el.classList.remove("is-dirty");
    dropDraft(el);
    el._first = 0; el._retryN = 0; el._refused = false;
    clearTimeout(el._retryT);
  };
  const tidy = (el) => {                                    // after the caret has gone: show the text as stored
    if (document.activeElement === el || el.textContent === el.dataset.was) return;
    if (valOf(el, el.textContent) === valOf(el, el.dataset.was)) el.textContent = el.dataset.was;
  };
  const commitEdit = async (el, { final }) => {
    clearTimeout(el._t); el._t = null;
    const val = valOf(el, el.textContent);
    const was = valOf(el, el.dataset.was);
    if (val === was) { clean(el); tidy(el); return; }       // nothing to save
    const st = store(el);
    if (!st) return;
    if (el.dataset.saving) { el._again = true; return; }    // the save in flight runs this again when it lands
    const i = Number(el.dataset.beat), field = el.dataset.field, mode = el.dataset.agmode;
    const refuse = (text) => {                              // while typing, say nothing yet: the line may still change
      if (!final) return;
      el._refused = true;
      agLineMsg(el, text);
      st.status?.("stopped");
    };
    const conflict = () => {
      el.classList.remove("is-dirty");
      dropDraft(el);
      st.repaint();
      const q = `[data-ag="${el.dataset.ag}"][data-agid="${CSS.escape(el.dataset.agid)}"]`;
      const again = document.querySelector(`[data-edit="${el.dataset.edit}"]${q}[data-field="${field}"]`)
        || document.querySelector(`[data-edit]${q}`);
      if (again) agLineMsg(again, `This script changed since the page drew it, so that line wasn't saved over it. This is the saved version. What you typed: “${val}”`);
    };
    let out = "", list = null, next = null;
    if (el.dataset.edit === "top") {
      const now = st.readTop ? st.readTop(field) : null;
      if (now == null || valOf(el, now) !== was) { conflict(); return; }
      out = val.trim() ? val : "";                          // cleared: the line is not drawn next time
      const why = st.check ? st.check(field, out) : "";
      if (why) { refuse(why); return; }
    } else {
      const beats = st.read() || [];
      const cur = beats[i];
      const now = cur == null ? null
        : mode === "fields" ? String(cur[field] ?? "") : (agBeatParse(cur, mode)[field]?.v ?? null);
      if (now === null || agNorm(now) !== was) { conflict(); return; }
      if (mode === "fields") {
        const b = { ...cur, [field]: val };
        next = agNorm(b.say) || agNorm(b.do) || agNorm(b.show) ? b : "";
      } else {
        next = agBeatSplice(cur, mode, field, val);
      }
      if (next === null) {
        refuse("That change can't be saved on this line without rewriting the rest of the beat, so it isn't saved. "
          + (st.pencil ? "Use the pencil to edit the whole beat, or change the line back." : "Change the line back to keep it."));
        return;
      }
      if (next === "") {
        if (!final) return;                                 // a cleared beat goes only once its line is left
        const keep = st.protect ? st.protect(i) : "";
        if (keep) { el.textContent = el.dataset.was; clean(el); agLineMsg(el, keep); return; }
      }
      list = beats.slice();
      if (next === "") list.splice(i, 1);                   // every line cleared: the beat goes
      else list[i] = next;
    }
    el.dataset.saving = "1";
    let shown;
    try {
      shown = el.dataset.edit === "top" ? await st.writeTop(field, out) : await st.write(list, el._burst || null);
    } catch (ex) {
      agLineMsg(el, st.failText ? st.failText(ex) : "Couldn't save that line yet. lynxr keeps trying.");
      st.status?.("failed");
      clearTimeout(el._retryT);
      el._retryN = (el._retryN || 0) + 1;
      el._retryT = setTimeout(() => { if (el.isConnected) commitEdit(el, { final: document.activeElement !== el }); },
        AG_RETRY_MS[Math.min(el._retryN - 1, AG_RETRY_MS.length - 1)]);
      return;
    } finally {
      delete el.dataset.saving;
    }
    agLineMsg(el, "");
    if (next === "") { clean(el); st.repaint(); return; }   // the row goes, and later indices shift
    el.dataset.was = el.dataset.edit === "top" ? (shown == null ? out : String(shown)) : val;   // the new baseline
    if (valOf(el, el.textContent) === valOf(el, el.dataset.was)) clean(el);
    else putDraft(el);                                      // typed on while it saved: that part is still to come
    tidy(el);
    st.saved(field);
    if (el._again) { el._again = false; commitEdit(el, { final: document.activeElement !== el }); }
  };
  root.querySelectorAll("[data-edit][data-ag]").forEach((el) => {
    el.dataset.was = el.textContent;                        // the stored value as drawn (captured at wire time, not on focus)
    el._commitNow = () => commitEdit(el, { final: true });
    // A line draft from a tab that died, or a save that never landed: back in, while the line still reads what it did.
    let d = null;
    try { d = JSON.parse(localStorage.getItem(keyOf(el))); } catch { d = null; }
    if (d && typeof d.text === "string") {
      if (d.was === el.textContent && valOf(el, d.text) !== valOf(el, d.was)) {
        el.textContent = d.text;
        el.classList.add("is-dirty");
        setTimeout(() => commitEdit(el, { final: true }), 0);
      } else dropDraft(el);
    }
    el.addEventListener("paste", (e) => {
      e.preventDefault();
      const t = (e.clipboardData || window.clipboardData).getData("text/plain");
      document.execCommand("insertText", false, valOf(el, t));
    });
    el.addEventListener("input", () => {
      clearTimeout(el._t); el._t = null;
      if (valOf(el, el.textContent) === valOf(el, el.dataset.was)) { clean(el); return; }
      el.classList.add("is-dirty");
      putDraft(el);
      store(el)?.status?.("saving");
      if (!el._first) el._first = Date.now();
      el._t = setTimeout(() => commitEdit(el, { final: false }),
        Math.max(0, Math.min(AG_AUTOSAVE_MS, el._first + AG_AUTOSAVE_MAX_MS - Date.now())));
    });
    // A phone keyboard covers the bottom of the screen: keep the line being edited above it.
    el.addEventListener("focus", () => {
      el._burst = new Set();
      setTimeout(() => { if (document.activeElement === el) agKeepInView(el); }, 300);
    });
    el.addEventListener("blur", () => {
      const done = () => { el._burst = null; };
      if (el.classList.contains("is-dirty")) commitEdit(el, { final: true }).finally(done);
      else { tidy(el); done(); }
    });
    // stopPropagation: the video modal closes on a document-level Escape; here Escape only leaves the line.
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.shiftKey && multi(el)) { e.stopPropagation(); return; }
      if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); el.blur(); }
    });
  });
}

// Status at last paint, so an entry that flips queued -> done while the page is
// open announces itself (opens + flashes) instead of quietly changing a chip.
const BP_SEEN = new Map();
const BP_FLASH = new Set();
/* Which blueprints are open for editing. Ids only — the working copy lives in
   the textareas until Save, so Cancel needs no undo buffer and a reload cannot
   resurrect a half-finished edit. Not persisted, deliberately: "open in the
   editor" is a state of this session, not of the blueprint. */
const BP_EDITING = new Set();
/* The hook is derived at render time too (realScript: the transcript's hook, else its first
   segment), so an in-place hook edit is an override beside editedBeats: b.editedHook, which may be
   "" (cleared). A blueprint has no CTA or caption line. Revert drops both overrides. */
const bpHook = (b, s) => b.editedHook ?? s?.hook ?? "";
const bpEdited = (b) => !!b.editedBeats || b.editedHook != null;

/* VIDEO BLUEPRINTS ARE HIDDEN (owner decision, 2026-09-28). Nothing runs pipeline/process_blueprints.py
   any more — the Fly worker runs process_adaptations, process_campaigns and brief_clips, GitHub runs
   process_adaptations — so a pasted link sat at "waiting for pipeline" for good; and the section told
   staff "nothing goes to a third party" while its shot list and tags call Anthropic. HIDDEN, NOT
   DELETED: every client's `blueprints` array stays in its record and syncs untouched, and
   blueprintsBoxHtml / bindBlueprints are kept whole. true brings the section back exactly as it was. */
const SHOW_BLUEPRINTS = false;

function blueprintsBoxHtml(client) {
  const bps = client.blueprints || [];
  const item = (b) => {
    const justReady = BP_SEEN.get(b.id) === "queued" && b.status === "done";
    if (justReady) BP_FLASH.add(b.id);
    BP_SEEN.set(b.id, b.status);
    const flash = BP_FLASH.has(b.id);
    BP_FLASH.delete(b.id);

    const bhref = b.url ? safeUrl(b.url) : null;
    const s = b.status === "done" ? realScript(bpAsRow(b)) : null;
    // "done" alone doesn't mean there's a script: a music-only video finishes
    // successfully with nothing to show, and calling that "script ready" sends
    // you clicking into an empty row.
    // A blueprint is only complete with BOTH halves: the spoken script
    // (local Whisper, free) and the visual layer (shot list + tags, paid).
    // Say which one you're looking at rather than calling half of it "ready".
    const hasShots = !!(b.shots || []).length;
    const chip = b.status === "error" ? `<span class="chip bad">couldn't fetch</span>`
      : b.status !== "done" ? `<span class="chip bp-wait"><i class="bp-dot"></i>waiting for pipeline</span>`
      : !s ? `<span class="chip">no speech found</span>`
      : hasShots ? `<span class="chip good">blueprint ready</span>`
      : `<span class="chip">script only</span>`;
    const id = escapeHtml(b.id);

    let body;
    if (b.status === "queued") {
      body = `<p class="bp-hint">Queued. The pipeline checks every few minutes — the verbatim
        script and timed beats appear here on their own, no need to stay on this page.</p>`;
    } else if (b.status === "error") {
      body = `<p class="bp-hint bad">${escapeHtml(b.note || "The video couldn't be downloaded.")}</p>
        <div class="bp-actions">
          <button type="button" class="ghost bp-retry" data-bpid="${id}">Try again</button>
          <span class="bp-icons">
            <button type="button" class="ghost danger icon-only bp-del" data-bpid="${id}"
              aria-label="Delete this blueprint" title="Delete this blueprint">
              <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
                stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                ><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>
            </button>
          </span>
        </div>`;
    } else if (s) {
      // Missing visuals is the common case while API credits are out, and it
      // is invisible in the beats themselves — they just quietly lack their
      // ON SCREEN line. Name it, rather than letting it read as "that's all
      // this video had".
      const partial = !hasShots || !b.tags;
      const outOfCredits = /credit balance/i.test(b.note || "");
      body = `
        ${b.tags ? `<div class="chips bp-tags">${["format_type", "hook_pattern", "niche_category", "target_audience", "visual_hook"]
          .map((d) => b.tags[d] ? `<span class="chip">${escapeHtml(b.tags[d])}</span>` : "").join("")}</div>` : ""}
        ${partial ? `<p class="bp-hint bp-partial">Spoken words only — no ${[!hasShots ? "shot list" : "", !b.tags ? "tags" : ""].filter(Boolean).join(" or ")}.
            ${outOfCredits
              ? `The visual pass (framing and on-screen text beneath each beat) runs on the Anthropic API and the balance is empty. Top up, then hit Try again.`
              : escapeHtml(b.note || "The visual pass didn't run.")}</p>`
          : b.note ? `<p class="bp-hint">${escapeHtml(b.note)}</p>` : ""}
        ${bpHook(b, s) ? `<div class="bp-hook"><span class="bp-hook-lbl">Hook</span>${
          agTopHtml(bpHook(b, s), "hook", { ag: "bp", id: b.id }, { quoted: true })}</div>` : ""}
        <div class="bp-heading">${escapeHtml(s.heading)}${
          bpEdited(b) ? ` <span class="chip">edited</span>` : ""}</div>
        ${/* EDITING. The beats shown are DERIVED at render time —
              realScript(bpAsRow(b)) rebuilds them from the Whisper transcript
              and the shot list every paint — so there is nothing in the record
              to type into. An edit is therefore stored as an OVERRIDE
              (b.editedBeats) rather than written over the source: the
              transcript stays exactly as the pipeline produced it, "Try again"
              still has real data to rebuild from, and Revert is free.

              The textareas hold the beat STRINGS verbatim, in the same
              "[0-9s] words / ON SCREEN: … — text: "…"" shape the renderer
              parses. Editing the parsed pieces and re-serialising them would
              risk mangling a format we only read with a regex; editing the
              string round-trips exactly. */""}
        ${BP_EDITING.has(b.id) ? `
          <div class="bp-editor">
            ${(b.editedBeats || s.beats).map((bt, i) => `
              <textarea class="bp-beat-edit grow" data-i="${i}" rows="2"
                aria-label="Beat ${i + 1}">${escapeHtml(bt)}</textarea>`).join("")}
            <div class="bp-actions">
              <button type="button" class="btn bp-save" data-bpid="${id}">Save changes</button>
              <button type="button" class="ghost bp-cancel" data-bpid="${id}">Cancel</button>
              ${bpEdited(b) ? `<button type="button" class="ghost bp-revert" data-bpid="${id}"
                title="Discard your edits and show the pipeline's own version">Revert to original</button>` : ""}
            </div>
          </div>`
        : `<ol class="${AG_TIMED.ol}">${(b.editedBeats || s.beats).map((bt, i) =>
            /* each line also edits in place (agWireInlineEdit), into the same b.editedBeats override */
            bpBeatHtml(bt, !b.script?.has_speech,
              { ag: "bp", id: b.id, mode: b.script?.has_speech ? "spoken" : "silent", i })).join("")}</ol>`}
        ${/* Same action row as the creator app's script cards: icon-only copy,
              edit and delete, pushed right by .bp-icons so the destructive one
              is not adjacent to the one you press most. "Try again" keeps its
              words — it is rare, and no icon says "re-run the pipeline". */""}
        <div class="bp-actions">
          ${partial ? `<button type="button" class="ghost bp-retry" data-bpid="${id}">Try again</button>` : ""}
          <span class="bp-icons">
            <button type="button" class="ghost icon-only bp-copy" data-bpid="${id}"
              aria-label="Copy this script" title="Copy this script">
              <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
                stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                ><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>
            </button>
            ${BP_EDITING.has(b.id) ? "" : `
            <button type="button" class="ghost icon-only bp-edit" data-bpid="${id}"
              aria-label="Edit this script" title="Edit this script">
              <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                ><path d="M16.8 3.8a2.1 2.1 0 0 1 3 3L8.5 18.1l-4 1 1-4z"/><path d="M14.5 6.1l3.4 3.4"/></svg>
            </button>`}
            <button type="button" class="ghost danger icon-only bp-del" data-bpid="${id}"
              aria-label="Delete this blueprint" title="Delete this blueprint">
              <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
                stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                ><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>
            </button>
          </span>
        </div>`;
    } else {
      const sc = b.script || {};
      body = `<p class="bp-hint">Whisper found no usable speech${sc.language ? ` — detected ${escapeHtml(sc.language)}` : ""}${sc.duration ? `, ${Math.round(sc.duration)}s of audio` : ""}.
        Usually that means the video is music-only; a visual shot list would still describe it.</p>
        ${b.note ? `<p class="bp-hint">${escapeHtml(b.note)}</p>` : ""}
        <div class="bp-actions">
          <button type="button" class="ghost bp-retry" data-bpid="${id}">Try again</button>
          <span class="bp-icons">
            <button type="button" class="ghost danger icon-only bp-del" data-bpid="${id}"
              aria-label="Delete this blueprint" title="Delete this blueprint">
              <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
                stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                ><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>
            </button>
          </span>
        </div>`;
    }

    return `<details class="bp-item bp-${escapeHtml(b.status)}${flash ? " bp-flash" : ""}"${justReady ? " open" : ""} data-bpid="${id}">
      <summary>
        <span class="bp-caret" aria-hidden="true">▸</span>
        ${bpThumbHtml(b)}
        <span class="bp-name">${escapeHtml(b.name || "video")}</span>
        ${chip}
        <span class="bp-when">${escapeHtml(agoLabel(b.addedAt))}</span>
        ${bhref ? `<a class="bp-open" href="${escapeHtml(bhref)}" target="_blank" rel="noopener noreferrer" title="Open the original post">↗</a>` : ""}
      </summary>
      ${/* Delete moved INTO each branch's action row (with copy, as icons) so
            there is one row of controls rather than a row plus a loose button
            underneath. Every branch renders exactly one .bp-del — do not add
            one back here, or armDelete wires two buttons to the same id. */""}
      <div class="bp-body">
        ${body}
      </div>
    </details>`;
  };
  // The creator app has its own composer, but the agency side needs its own way
  // in: a blueprint here is filed against THIS client, and staff paste links for
  // clients who never touch creator.html. This form went missing for a while and
  // nothing complained — bindBlueprints null-guards every element, so the
  // handlers just went quiet. Keep the ids in sync with bindBlueprints.
  return `<div class="section blueprints-box">
    <div class="sec-head">
      <h2>Video blueprints <span class="pill">${bps.length}</span></h2>
      <button type="button" class="lib-plus" id="bp-add"
        title="Add a video by link" aria-label="Add a video by link">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"
          aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
      </button>
    </div>
    ${/* Starts hidden; the + above reveals it (bindBlueprints sets
          .hidden = false). `hidden` alone is not enough — .post-form sets
          display:flex, and an author rule outranks the UA [hidden] rule, so
          .bp-form[hidden] in app.css is what actually keeps it off the page.

          The note stays a sibling and follows the form's state through the
          .bp-form[hidden] ~ #bp-note rule, so the + needs to touch only the
          form. Inside the form it became a flex item and .note's 70ch cap let
          it sit beside the button instead of taking its own row.

          The submit button carries no id — the + above owns #bp-add, and
          type="submit" is what submits a form. */""}
    ${/* Same component as the creator app's composer — .composer-row wraps the
          input and the arrow send button in one rounded pill, with .bp-plat
          sitting inline just left of the button. Reusing those classes rather
          than restyling a .post-form keeps the two sides identical for free.
          The outer sticky .composer wrapper is deliberately NOT used: that one
          pins to the foot of the creator's scrolling pane. */""}
    <form class="composer-row bp-form" id="bp-form" novalidate hidden>
      <input type="url" id="bp-url" placeholder="Paste a TikTok / Instagram / Facebook / YouTube link"
        autocomplete="off" spellcheck="false" aria-label="Paste a video link">
      <span class="bp-plat" id="bp-plat"></span>
      <button type="submit" class="composer-send" aria-label="Get the script">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
      </button>
    </form>
    <p class="bp-msg" id="bp-msg" role="status" aria-live="polite"></p>
    <p class="note" id="bp-note">Paste a posted video's link — the pipeline transcribes it on our
      machine (nothing goes to a third party) and the exact spoken script with timed beats appears
      here.</p>
    ${bps.length ? `<div class="bp-list">${bps.map(item).join("")}</div>`
                 : `<p class="note">No blueprints yet.</p>`}
  </div>`;
}

/** Transient inline feedback — replaces overwriting the permanent help text,
    which left stale error copy sitting under the field forever. */
let BP_MSG_T = null;
function bpMsg(text, tone) {
  const el = document.getElementById("bp-msg");
  if (!el) return;
  el.textContent = text;
  el.className = `bp-msg show${tone ? " " + tone : ""}`;
  clearTimeout(BP_MSG_T);
  BP_MSG_T = setTimeout(() => {
    const e2 = document.getElementById("bp-msg");
    if (e2) e2.className = "bp-msg";
  }, 4500);
}

/** Re-render the client page without the scroll jump a full innerHTML swap
    otherwise causes — the blueprints list sits well below the fold. */
function renderBriefsKeepScroll() {
  const y = window.scrollY;
  renderBriefs();
  window.scrollTo({ top: y });
}

function bindBlueprints(host, client) {
  // A link inside a <summary> would also toggle the card: the disclosure flip is
  // the summary's own activation behaviour, so the click has to be stopped at
  // the anchor. Its navigation is a default action and still happens.
  // This covers the thumbnail AND the ↗ beside it — the ↗ has always opened the
  // post and flipped the card open behind the new tab, which is the same bug
  // creator.js fixed with stopSummaryLinks(). Re-run on every render; the rows
  // are rebuilt, so the old listeners go with them.
  host.querySelectorAll("summary a").forEach((el) =>
    el.addEventListener("click", (e) => e.stopPropagation()));

  // Covers arrive asynchronously and drop into the pending slots bpThumbHtml
  // left behind. The hosted pass is what can fill an INSTAGRAM row: if the same
  // video was ever turned into a creator script, process_adaptations.py already
  // published its frame under the same canonUrl key.
  const bpRows = (client.blueprints || []).map(bpThumbRow);
  fillTikTokThumbs(bpRows);
  fillHostedCovers(bpRows);

  // The + reveals the add-by-link form and puts the cursor in it. Written
  // against whatever form is present rather than rendering one here, because
  // the form itself is being restored separately — if it is not on the page
  // yet, say so instead of doing nothing.
  document.getElementById("bp-add")?.addEventListener("click", () => {
    const form = document.getElementById("bp-form");
    const url = document.getElementById("bp-url");
    if (!form || !url) {
      bpMsg("The add-by-link form isn't on this page yet — paste the link in the creator app for now.", "bad");
      return;
    }
    form.hidden = false;
    url.focus();
  });
  // Link-only: a pasted post URL becomes a queued blueprint entry. The pipeline
  // fetches the media itself (yt-dlp), so nothing is uploaded from the browser.
  const urlEl = document.getElementById("bp-url");
  const platEl = document.getElementById("bp-plat");
  // Recognize the platform as the link is typed/pasted, so it's obvious the URL
  // parsed before submitting rather than after.
  const showPlat = () => {
    if (!urlEl || !platEl) return;
    const raw = (urlEl.value || "").trim();
    const u = raw ? normalizeClientUrl(raw) : null;
    const plat = u ? platformOf(u) : null;
    platEl.textContent = u ? (plat || "not supported") : "";
    platEl.className = "bp-plat" + (u ? (plat ? " on" : " on bad") : "");
  };
  if (urlEl) { urlEl.addEventListener("input", showPlat); showPlat(); }
  // Clear-when-fixed: a link that now passes, or a box emptied to start over.
  urlEl?.addEventListener("input", () => {
    if (urlEl.value.trim() && !ingestibleLink(urlEl.value)) return;
    if (!clearInvalid(urlEl)) return;
    const m = document.getElementById("bp-msg");
    if (m) { m.textContent = ""; m.className = "bp-msg"; }
  });

  const bpForm = document.getElementById("bp-form");
  if (bpForm) bpForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const rawUrl = (urlEl.value || "").trim();
    const url = rawUrl ? normalizeClientUrl(rawUrl) : null;
    /* An error here stays until the field is fixed (see the input listener
       above) — bpMsg's own 4.5s fade is for confirmations. */
    const refuse = (text) => {
      bpMsg(text, "bad"); clearTimeout(BP_MSG_T);
      markInvalid(urlEl, "bp-msg"); urlEl.focus(); if (rawUrl) urlEl.select();
    };
    if (!rawUrl) { refuse(`Paste a ${SUPPORTED_LIST} video link first.`); return; }
    if (!url) { refuse(`That isn't a link — paste the address of a ${SUPPORTED_LIST} video.`); return; }
    if (!platformOf(url)) {
      const h = hostOf(url);
      refuse(`Blueprints read ${SUPPORTED_LIST} links`
        + (h ? ` — that one is from ${h}.` : "."));
      return;
    }
    clearInvalid(urlEl);
    const fresh = loadClients();
    const c = fresh.find((x) => x.id === client.id);
    if (!c) return;
    c.blueprints = c.blueprints || [];
    if (c.blueprints.some((b) => b.url && canonUrl(b.url) === canonUrl(url))) {
      bpMsg("That link is already in the list.", "bad");
      return;
    }
    // Queue FIRST, fetch the caption after: the oEmbed round-trip took about a
    // second, and making the row wait on it made adding feel broken.
    const id = newId();
    c.blueprints.unshift({ id, name: url.replace(/^https?:\/\//, "").slice(0, 60), url,
                           status: "queued", addedAt: new Date().toISOString() });
    persistClients(fresh);
    urlEl.value = "";
    showPlat();
    BP_FLASH.add(id);
    bpMsg("Queued — the script lands here on its own.", "good");
    renderBriefsKeepScroll();

    // A caption is a far better label than a URL tail. Patch the row in place
    // when it arrives; no re-render, so nothing the user is reading moves.
    try {
      const meta = await fetchPostMeta(url);
      if (!meta.caption) return;
      const list = loadClients();
      const cc = list.find((x) => x.id === client.id);
      const bb = cc?.blueprints?.find((x) => x.id === id);
      if (!bb) return;
      bb.name = meta.caption.slice(0, 60);
      persistClients(list);
      const nameEl = document.querySelector(`.bp-item[data-bpid="${CSS.escape(id)}"] .bp-name`);
      if (nameEl) nameEl.textContent = bb.name;
    } catch { /* oEmbed blocked or unsupported — the URL tail stands */ }
  });

  host.querySelectorAll(".bp-retry").forEach((btn) => {
    btn.addEventListener("click", () => {
      const fresh = loadClients();
      const c = fresh.find((x) => x.id === client.id);
      const b = c?.blueprints?.find((x) => x.id === btn.dataset.bpid);
      if (!b) return;
      b.status = "queued";
      delete b.note;
      delete b.attemptedAt;
      persistClients(fresh);
      bpMsg("Re-queued for the next pipeline pass.", "good");
      renderBriefsKeepScroll();
    });
  });
  /* MANUAL EDITING of a blueprint. Nothing here calls the API or costs
     anything — it rewrites text the pipeline already produced.

     Every one of these re-renders, which rebuilds the <details> from scratch
     and loses the open state, so the card snaps shut on save and hides the
     change you just made. Reopen it after each paint — the same fix the
     creator app needed. */
  const bpKeepOpen = (bpid) => {
    renderBriefsKeepScroll();
    document.querySelectorAll(`.bp-item[data-bpid="${CSS.escape(bpid)}"]`)
      .forEach((el) => { el.open = true; });
  };
  host.querySelectorAll(".bp-edit").forEach((btn) => btn.addEventListener("click", () => {
    BP_EDITING.add(btn.dataset.bpid);
    bpKeepOpen(btn.dataset.bpid);
  }));
  host.querySelectorAll(".bp-cancel").forEach((btn) => btn.addEventListener("click", () => {
    BP_EDITING.delete(btn.dataset.bpid);
    bpKeepOpen(btn.dataset.bpid);
  }));
  host.querySelectorAll(".bp-save").forEach((btn) => btn.addEventListener("click", () => {
    const card = btn.closest(".bp-item");
    const beats = [...card.querySelectorAll(".bp-beat-edit")]
      .map((t) => t.value.trim())
      .filter(Boolean);            // a beat cleared to nothing is one you deleted
    const fresh = loadClients();
    const c = fresh.find((x) => x.id === client.id);
    const b = c?.blueprints?.find((x) => x.id === btn.dataset.bpid);
    if (!b) return;
    b.editedBeats = beats;
    persistClients(fresh);
    BP_EDITING.delete(btn.dataset.bpid);
    bpMsg("Saved.", "good");
    bpKeepOpen(btn.dataset.bpid);
  }));
  /* Revert drops the override so the derived version shows again. The
     transcript and shot list were never touched, so this always has something
     to fall back to. */
  host.querySelectorAll(".bp-revert").forEach((btn) => btn.addEventListener("click", () => {
    const fresh = loadClients();
    const c = fresh.find((x) => x.id === client.id);
    const b = c?.blueprints?.find((x) => x.id === btn.dataset.bpid);
    if (!b) return;
    delete b.editedBeats;
    delete b.editedHook;
    persistClients(fresh);
    BP_EDITING.delete(btn.dataset.bpid);
    bpMsg("Back to the pipeline's version.", "good");
    bpKeepOpen(btn.dataset.bpid);
  }));

  /* IN-PLACE LINE EDITS land in the same b.editedBeats override the pencil editor writes (the hook
     in b.editedHook beside it), so the pencil's Revert and the "edited" chip cover all of them. */
  const findBp = (list, bpid) => list.find((c) => c.id === client.id)?.blueprints?.find((x) => x.id === bpid);
  agWireInlineEdit(host.querySelector(".bp-list"), (el) => {
    const bpid = el.dataset.agid;
    if (!findBp(loadClients(), bpid)) return null;
    return {
      pencil: true,
      read: () => {
        const b = findBp(loadClients(), bpid);
        if (!b) return null;
        return b.editedBeats || realScript(bpAsRow(b))?.beats || null;
      },
      write: (beats) => {
        const fresh = loadClients();
        const b = findBp(fresh, bpid);
        if (!b) throw new Error("gone");
        b.editedBeats = beats;
        persistClients(fresh);
      },
      readTop: (field) => {
        const b = findBp(loadClients(), bpid);
        return b && field === "hook" ? bpHook(b, realScript(bpAsRow(b))) : null;
      },
      writeTop: (field, val) => {
        const fresh = loadClients();
        const b = findBp(fresh, bpid);
        if (!b || field !== "hook") throw new Error("gone");
        b.editedHook = val;
        persistClients(fresh);
      },
      saved: () => agMarkEdited(el.closest(".bp-item")?.querySelector(".bp-heading")),
      repaint: () => bpKeepOpen(bpid),
    };
  });

  host.querySelectorAll(".bp-copy").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const b = (loadClients().find((c) => c.id === client.id)?.blueprints || [])
        .find((x) => x.id === btn.dataset.bpid);
      const s = b && realScript(bpAsRow(b));
      if (!s) return;
      // b.editedBeats first: copy has to give you what is on the screen. `s` is
      // rebuilt from the transcript every call, so using s.beats here would
      // quietly hand back the pipeline's version and lose every manual edit.
      const hook = bpHook(b, s);
      const text = `${s.heading}\n` + (hook ? `HOOK: "${hook}"\n\n` : "\n")
        + (b.editedBeats || s.beats).join("\n");
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = "Copied ✓";
        setTimeout(() => { btn.textContent = "Copy script"; }, 1500);
      } catch { /* clipboard denied */ }
    });
  });
  host.querySelectorAll(".bp-del").forEach((btn) => {
    armDelete(btn, "Delete", () => {
      const fresh = loadClients();
      const c = fresh.find((x) => x.id === client.id);
      if (!c) return;
      const b = (c.blueprints || []).find((x) => x.id === btn.dataset.bpid);
      c.blueprints = (c.blueprints || []).filter((x) => x.id !== btn.dataset.bpid);
      persistClients(fresh);
      BP_SEEN.delete(btn.dataset.bpid);
      // Legacy uploads still hold a storage object — clean it up best-effort.
      if (b && b.status === "queued" && b.path) sbDeleteFile("lynxr-blueprints", b.path).catch(() => {});
      renderBriefsKeepScroll();
    });
  });
}

/** Videos picked on the client page, carried into the next brief's cart.
    rowKey -> row, cleared once startNextWeekBrief has consumed them. */
let SUGGEST_PICKS = new Map();

// Six fills two rows of three and keeps the section above the fold; the rest
// arrive three at a time so the grid never reflows into a ragged row. Reset per
// client so opening a different folder doesn't inherit the last one's depth.
const SUGGEST_PAGE = 6;
const SUGGEST_STEP = 3;
let SUGGEST_SHOWN = SUGGEST_PAGE;
let SUGGEST_SHOWN_FOR = null;

/** One suggestion card. Extracted so "load more" can APPEND new cards to the
    existing grid instead of re-rendering the whole section — re-rendering threw
    away already-loaded thumbnails and any open detail panel, and it let the
    browser's scroll anchoring pin the button in place. */
function sugCardHtml({ row, edge }) {
  const k = rowKey(row);
  const picked = SUGGEST_PICKS.has(k);
  const href = safeUrl(row.url);
  const er = row.engagement_rate ? parseFloat(row.engagement_rate).toFixed(2) + "%" : "\u2014";
  // Collapsed shows only the two facts that decide "is this worth a look":
  // how far it beat its pocket, and how big it got. Everything else is one
  // click away — eight cards of full metadata is a wall, not a shelf.
  const detail = (label, val) => val
    ? `<div class="sug-drow"><span class="sug-dk">${label}</span><span class="sug-dv">${escapeHtml(String(val))}</span></div>` : "";
  // The cover is the card's face (2026-09-16): views and the score ride on it
  // as chips, the creator library tile's layout. frameHtml stays untouched
  // inside .vface, and playInFrame only swaps the frame's own children, so the
  // chips survive a play.
  return `
  <article class="vcard sug-card${picked ? " picked" : ""}" data-key="${escapeHtml(k)}">
    <div class="vface">
      ${frameHtml(row)}
      ${viewsChipHtml(compact(views(row)))}
      ${(() => {
        const t = typeScore(row);
        if (!t) return `<span class="vchip sug-score s-none" title="Too few videos of this type to judge it">\u2013<i>/10</i></span>`;
        const band = t.score >= 7 ? "good" : t.score >= 5 ? "even" : "bad";
        return `<span class="vchip sug-score ${band}" tabindex="0" role="button" aria-label="Opportunity score ${t.score} out of 10">${t.score}<i>/10</i></span>`;
      })()}
    </div>
    <div class="vmeta">
      <div class="vtitle" title="${escapeHtml(row.title || "")}">${escapeHtml(row.title || "(no caption)")}</div>
      <div class="vrow sug-acts">
        <button type="button" class="sug-more" aria-expanded="false">Details</button>
        <label class="vpick"><input type="checkbox" class="sugcheck" ${picked ? "checked" : ""}><span class="vpick-txt">${picked ? "Added" : "Add"}</span></label>
      </div>
      <div class="sug-detail" hidden>
        ${detail("format", `${row.format_type || "\u2014"} \u00d7 ${row.hook_pattern || "\u2014"}`)}
        ${(() => {
          const t = typeScore(row);
          if (!t) return detail("score", "\u2013 (too few videos of this type)");
          return detail("score", `${t.score}/10 \u2014 ${scoreVerdict(t.score)}`)
            + detail("saturation", `${(t.share * 100).toFixed(1)}% of ${row.niche_category} on ${row.platform} (${t.n} videos)`)
            + detail("type reach", `${t.reach.toFixed(1)}\u00d7 the typical type here (${compact(t.med)} median)`);
        })()}
        ${detail("this video", `${edge.x.toFixed(1)}\u00d7 the ${compact(edge.med)} median of its ${edge.n} closest peers`)}
        ${detail("platform", row.platform)}
        ${detail("creator", row.creator)}
        ${detail("niche", row.niche_category)}
        ${detail("audience", row.target_audience)}
        ${detail("visual hook", row.visual_hook)}
        ${detail("cta", row.cta_type)}
        ${detail("length", row.length_bucket)}
        ${detail("engagement", er)}
        ${detail("likes", compact(+row.likes || 0))}
        ${detail("comments", compact(+row.comments || 0))}
        ${href ? `<a class="sug-open" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">open on ${escapeHtml(row.platform || "platform")} \u2197</a>` : ""}
      </div>
    </div>
  </article>`;
}

/** The load-more control, rebuilt in place as the remaining count changes. */
const sugMoreRowHtml = (left) => left
  ? `<div class="sug-more-row">
      <button type="button" class="ghost" id="sug-loadmore">Load ${Math.min(SUGGEST_STEP, left)} more
        <span class="lbl">${left} left</span></button>
    </div>`
  : "";

/** Per-VIDEO suggestions for this client. Deliberately separate from the shelf:
    the shelf answers "which format should they run", this answers "which video
    should they copy", and the two disagree — the format with the worst median
    reach supplies the most individual overperformers. */
function suggestionsBoxHtml(client) {
  // Reset the reveal depth when a different client's folder opens.
  if (SUGGEST_SHOWN_FOR !== client.id) { SUGGEST_SHOWN = SUGGEST_PAGE; SUGGEST_SHOWN_FOR = client.id; }
  // Score deeper than we show, so "load more" has somewhere to go.
  const { picks: all, widened, pocketed, seenBefore } = clientSuggestions(client, 30);
  const picks = all.slice(0, SUGGEST_SHOWN);
  const more = all.length - picks.length;
  // An empty section that renders nothing reads as a broken feature. Say which
  // wall it hit — the niche is too thin, or they have already been shown
  // everything that clears the bar.
  if (!picks.length) {
    const why = !client.niche
      ? `This client has no niche set, so there is nothing to match against. Set one on their next brief.`
      : !pocketed
      ? `Not enough tagged videos in <strong>${escapeHtml(client.niche)}</strong> yet to judge any of them
         fairly — a video is only scored once its niche × format × hook × platform pocket holds
         ${POCKET_MIN} others to compare it against.`
      : seenBefore
      ? `Everything in <strong>${escapeHtml(client.niche)}</strong> that beats its own pocket is already in
         one of their ${client.briefs.length} brief${client.briefs.length === 1 ? "" : "s"}.`
      : `Nothing in <strong>${escapeHtml(client.niche)}</strong> currently beats the median of its own pocket.`;
    return `<div class="section suggest-box">
      <h2>Suggested videos for ${escapeHtml(client.company)}</h2>
      <div class="empty"><p>${why}</p></div>
    </div>`;
  }
  return `<div class="section suggest-box">
    <h2>Suggested videos for ${escapeHtml(client.company)} <span class="pill">${all.length}</span></h2>
    ${/* The how-it-works paragraph that used to sit here is gone — the scoring
          is documented in HANDOFF.md and the per-card "N× its pocket" chip
          carries the same fact where it is actually useful. The widened
          warning stays: that one is about the DATA being thin, not about the
          method, and it changes how much you should trust the row. */""}
    ${widened ? `<p class="lbl">Too few videos tagged <strong>${escapeHtml(client.niche)}</strong>
      to rank reliably, so this draws from the whole database — treat it as directional.</p>` : ""}
    <div class="suggest-grid">
      ${picks.map(sugCardHtml).join("")}
    </div>
    ${sugMoreRowHtml(more)}
  </div>`;
}

// One tooltip node for the whole page, parented to <body>. It CANNOT live
// inside the card: .vcard sets overflow:hidden, so anything overflowing a card
// is clipped. Fixed positioning against the chip's rect sidesteps that and any
// stacking context the grid introduces.
let SCORE_TIP = null;
function scoreTip() {
  if (!SCORE_TIP) {
    SCORE_TIP = document.createElement("div");
    SCORE_TIP.className = "score-tip";
    SCORE_TIP.hidden = true;
    document.body.appendChild(SCORE_TIP);
  }
  return SCORE_TIP;
}

/** Explain the number. Deliberately ONE line — the score, the axes and the
    per-video multiple all live in the card's Details panel, so the hover only
    has to say which way the scale runs. */
function showScoreTip(chip, row) {
  const tip = scoreTip();
  tip.innerHTML = `<span class="st-arrow"></span><p class="st-foot">${
    typeScore(row)
      ? "10 = hardly anyone makes it and it performs. 1 = everyone makes it and it flops."
      : "Too few videos of this type in the database to score it."}</p>`;
  tip.hidden = false;
  // Prefer above the chip, flip below when there is not room, and clamp to the
  // viewport on both axes so a card at any edge still shows the whole thing.
  const r = chip.getBoundingClientRect();
  const tr = tip.getBoundingClientRect();
  const GAP = 8, EDGE = 8;
  const roomAbove = r.top - GAP, roomBelow = window.innerHeight - r.bottom - GAP;
  const above = tr.height <= roomAbove || roomAbove > roomBelow;
  tip.style.top = Math.max(EDGE, Math.min(window.innerHeight - tr.height - EDGE,
    above ? r.top - tr.height - GAP : r.bottom + GAP)) + "px";
  const left = Math.max(EDGE,
    Math.min(window.innerWidth - tr.width - EDGE, r.left + r.width / 2 - tr.width / 2));
  tip.style.left = left + "px";
  // The arrow points at the CHIP, not at the panel's own centre — the two part
  // company whenever the panel is clamped against a viewport edge.
  tip.classList.toggle("above", above);
  tip.classList.toggle("below", !above);
  const arrow = tip.querySelector(".st-arrow");
  if (arrow) {
    arrow.style.left = Math.max(12, Math.min(tr.width - 22,
      r.left + r.width / 2 - left - 5)) + "px";
  }
}
const hideScoreTip = () => { if (SCORE_TIP) SCORE_TIP.hidden = true; };

/** Wire one suggestion card: play, expand, and the add-to-brief tick. */
function bindSugCard(card, row, client) {
  const chip = card.querySelector(".sug-score");
  if (chip) {
    const show = () => showScoreTip(chip, row);
    chip.addEventListener("mouseenter", show);
    chip.addEventListener("focus", show);
    chip.addEventListener("mouseleave", hideScoreTip);
    chip.addEventListener("blur", hideScoreTip);
  }
  card.querySelector(".vplay")?.addEventListener("click", () => {
    playInFrame(card.querySelector(".vframe"), row);
  });
  // Toggled in place rather than re-rendered: a re-render would collapse every
  // other open card (the same trap the <details> keepOpen helpers work around).
  const more = card.querySelector(".sug-more");
  more?.addEventListener("click", () => {
    const panel = card.querySelector(".sug-detail");
    const open = panel.hasAttribute("hidden");
    panel.toggleAttribute("hidden", !open);
    more.setAttribute("aria-expanded", String(open));
    more.textContent = open ? "Hide details" : "Details";
    card.classList.toggle("open", open);
  });
  card.querySelector(".sugcheck")?.addEventListener("change", (e) => {
    const on = e.target.checked;
    if (on) SUGGEST_PICKS.set(card.dataset.key, row);
    else SUGGEST_PICKS.delete(card.dataset.key);
    card.classList.toggle("picked", on);
    const txt = card.querySelector(".vpick-txt");
    if (txt) txt.textContent = on ? "Added" : "Add";
    refreshNextBriefBtn(client);
  });
}

/** Play buttons, the add-to-brief toggles, and load-more for the grid. */
function bindSuggestions(host, client) {
  const box = host.querySelector(".suggest-box");
  if (!box) return;
  const all = clientSuggestions(client, 30).picks;
  const rows = new Map(all.map(({ row }) => [rowKey(row), row]));
  fillTikTokThumbs([...rows.values()]);
  fillHostedCovers([...rows.values()]);

  box.querySelectorAll(".sug-card").forEach((card) => {
    const row = rows.get(card.dataset.key);
    if (row) bindSugCard(card, row, client);
  });

  const wireLoadMore = () => {
    const btn = box.querySelector("#sug-loadmore");
    if (!btn) return;
    btn.addEventListener("click", () => {
      const grid = box.querySelector(".suggest-grid");
      const from = SUGGEST_SHOWN;
      SUGGEST_SHOWN = Math.min(SUGGEST_SHOWN + SUGGEST_STEP, all.length);
      const added = all.slice(from, SUGGEST_SHOWN);

      // APPEND rather than re-render. Re-rendering the section threw away
      // already-decoded thumbnails and any open detail panel, and — because the
      // browser anchors scroll to keep visible content still — it pinned this
      // button at the same spot on screen while the page silently scrolled 800px.
      // Appending pushes the button down past the new row instead, which is
      // where it belongs: out of the way until you want it again.
      const tmp = document.createElement("div");
      tmp.innerHTML = added.map(sugCardHtml).join("");
      const fresh = [...tmp.children];
      fresh.forEach((card) => {
        grid.appendChild(card);
        const row = rows.get(card.dataset.key);
        if (row) bindSugCard(card, row, client);
      });
      fillTikTokThumbs(added.map((p) => p.row));
      fillHostedCovers(added.map((p) => p.row));

      // Rebuild the control in place with the new remaining count.
      const row = box.querySelector(".sug-more-row");
      const left = all.length - SUGGEST_SHOWN;
      if (!left) { row.remove(); return; }
      const holder = document.createElement("div");
      holder.innerHTML = sugMoreRowHtml(left);
      row.replaceWith(holder.firstElementChild);
      wireLoadMore();
    });
  };
  wireLoadMore();
}

/** Swap the Briefs header button between bare + and the labelled CTA as videos
    are ticked. Replaced wholesale rather than relabelled: the two are different
    elements (icon button vs .btn), and writing textContent onto the icon one
    would eat its svg — the same trap armDelete had. */
function refreshNextBriefBtn(client) {
  const old = document.getElementById("cl-nextbrief");
  if (!old) return;
  const total = client.briefs.length;
  const el = document.createElement("button");
  el.type = "button";
  el.id = "cl-nextbrief";
  if (SUGGEST_PICKS.size) {
    el.className = "btn sec-cta";
    el.textContent = `${SUGGEST_PICKS.size} pick${SUGGEST_PICKS.size === 1 ? "" : "s"} \u2192 brief ${total + 1}`;
  } else {
    // No picks: the section's + (#cb-new) is the campaign composer now, so
    // this slot stays an empty placeholder until something is ticked.
    const slot = document.createElement("span");
    slot.id = "cl-nextbrief";
    slot.hidden = true;
    old.replaceWith(slot);
    return;
  }
  el.addEventListener("click", () => startNextWeekBrief(client));
  old.replaceWith(el);
}

/* THE CLIENTS TAB IN CM MODE (plans lynxr-cm-portal.md, lynxr-cm-manager.md). One client: straight to its page, nothing
   to choose. Several: one card each. A CM's card carries the one thing a CM does there, "Create a new brief"; a manager
   sees EVERY client, so the cards only open (one ink button per screen, not a column of them). None: say who adds them. */
function renderCmHome(host) {
  if (CM_CLIENTS.length === 1) {
    CLIENT_VIEW = { id: CM_CLIENTS[0].id }; BRIEF_VIEW = null; CAMPAIGN_VIEW = null;
    renderBriefs();
    return;
  }
  if (!CM_CLIENTS.length) {
    host.innerHTML = `<div class="section"><div class="sec-head"><h2>Clients</h2></div>
      <div class="empty">${emptyMark("idle")}${CM_MANAGER
        ? `<p><strong>No clients yet.</strong></p>
        <p>Lynx Media Group adds clients in the agency app. They show up here when they do.</p>`
        : `<p><strong>You're not on a company yet.</strong></p>
        <p>Lynx Media Group adds you to the companies you work on. They show up here when they do.</p>`}</div></div>`;
    return;
  }
  const count = (c) => escapeHtml(cbClientCountText(c).replace(/^ · /, ""));
  host.innerHTML = `<div class="section"><div class="sec-head"><h2>Clients <span class="pill">${CM_CLIENTS.length}</span></h2></div>
    <div class="brief-stack cm-cos">` + CM_CLIENTS.map((c) => `
      <article class="bcard opens cm-co" data-id="${escapeHtml(c.id)}" role="button" tabindex="0" aria-label="Open ${escapeHtml(c.company)}">
        <div class="bcard-main minw0">
          <div class="bcard-title">${escapeHtml(c.company)}</div>
          <div class="lbl cl-brief-count" data-cid="${escapeHtml(c.id)}">${count(c)}</div>
        </div>
        ${CM_MANAGER ? "" : `<button type="button" class="btn cm-co-new" aria-label="Create a new brief for ${escapeHtml(c.company)}">Create a new brief</button>`}
      </article>`).join("") + `</div></div>`;
  host.querySelectorAll(".cm-co").forEach((card) => {
    const id = card.dataset.id;
    openOnCard(card, () => { CLIENT_VIEW = { id }; BRIEF_VIEW = null; CAMPAIGN_VIEW = null; renderBriefs(); window.scrollTo({ top: 0 }); });
    card.querySelector(".cm-co-new")?.addEventListener("click", (e) => {
      e.stopPropagation();
      CM_COMPOSE_FOR = id;
      CLIENT_VIEW = { id }; BRIEF_VIEW = null; CAMPAIGN_VIEW = null;
      renderBriefs();
      window.scrollTo({ top: 0 });
    });
  });
  cbLoadCampaignCounts().then(() => {
    if (CLIENT_VIEW || CAMPAIGN_VIEW) return;
    host.querySelectorAll(".cl-brief-count").forEach((el) => {
      const c = CM_CLIENTS.find((x) => x.id === el.dataset.cid);
      if (c) el.textContent = cbClientCountText(c).replace(/^ · /, "");
    });
  });
}

/* A CM's (or manager's) client page: the client, ONE big "Create a new brief" (the brief builder staff use, opened in
   place), that client's briefs, then its creators (clientCrewHtml; plan agency-creators-in-client-folders.md). No Edit
   brand, no Details, no suggested videos, no picked-video briefs (cm_clients() and mgr_clients() never return them).
   Inviting stays on the Creators tab. The button IS #cb-new, so bindBriefsSection wires it exactly as it wires staff's
   "New brief"; app.css hides it while the composer is open. */
function renderCmClientPage(host, client) {
  const sub = [client.niche, client.ctx?.audience].filter(Boolean).map(escapeHtml).join(" · ");
  host.innerHTML = `
    ${CM_CLIENTS.length > 1 ? `<nav class="crumbs" aria-label="Breadcrumb">
      <button type="button" class="crumb-link" id="cl-back">Clients</button>
      <span class="crumb-sep">›</span>
      <span class="crumb-here">${escapeHtml(client.company)}</span>
    </nav>` : ""}
    <div class="page-head cl-head cm-head">
      <div class="minw0">
        <div class="bcard-title">${escapeHtml(client.company)}</div>
        ${sub ? `<div class="lbl">${sub}</div>` : ""}
      </div>
    </div>
    <button type="button" class="btn cm-new" id="cb-new" aria-expanded="false" aria-controls="cb-compose">Create a new brief</button>
    ${briefsSectionHtml(client)}
    ${clientCrewHtml(client)}`;
  bindBriefsSection(host, client);
  clientCrewOpened(client);
  document.getElementById("cl-back")?.addEventListener("click", () => {
    CLIENT_VIEW = null; BRIEF_VIEW = null; CAMPAIGN_VIEW = null; renderBriefs();
  });
  if (CM_COMPOSE_FOR === client.id) {
    CM_COMPOSE_FOR = null;
    document.getElementById("cb-new")?.click();
  }
}

/* A CM'S CREATORS (owner, 2026-10-30: "they only need clients, creators at the top nav"; 2026-10-31: the creators move
   onto each client's page; plans ~/.claude/plans/lynxr-cm-manager.md and agency-creators-in-client-folders.md). The
   Creators tab is ONE big "Invite a creator" that opens the form in place; it asks which client only when the CM has
   more than one. The creators themselves are listed on each client's page (clientCrewHtml -> cmCrewCardsHtml). Each
   card names the CM's own companies it is on (other brands on the label are not shown) and carries one way off, for
   that client. cm_invite_creator() (supabase/cm_creators.sql) labels the invite with that company itself and refuses a
   company the CM is not on. cm_remove_creator() takes off only that company's brand. The DATABASE is the gate: a CM
   still has no policy on lynxr_roster. NOTHING IS EMAILED: the creator sees creator.js's invite popup the next time
   they open lynxr with that email. The tab is drawn into #roster-host by renderRoster -> cmCrewRepaint. A manager never
   comes here: their Creators tab is the staff one. */
const CM_CREW_CAP = 20;   // v_cap in supabase/cm_creators.sql; the database enforces it, this only words the refusal
let CM_CREW_FOR = null;   // a company id the invite form should open on (the send panel's "Go to Creators"), or null
const cmCo = (id) => CM_CLIENTS.find((c) => c.id === id) || null;
/** The CM's companies this roster row is on, in the CM's own company order. */
const cmCrewCos = (r) => CM_CLIENTS.filter((c) => Array.isArray(r.client_ids) && r.client_ids.includes(c.id));
/** "A", "A and B", "A, B and C". */
const cmAnd = (names) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** One sentence for a cm_invite_creator / cm_remove_creator answer: { ok: true, result, status } or { ok: false, reason }.
    Shown through cbMsg (textContent), so the company name needs no escaping here. */
function cmCrewSay(r, company) {
  const co = String(company || "this company");
  if (r?.ok) {
    if (r.result === "invited") return "Invited. lynxr doesn't email them: tell them to open lynxr.io with that email, and the invite pops up there.";
    if (r.result === "added") return r.status === "accepted"
      ? `Added. They were already on the Lynx roster, so you can send them ${co} briefs now.`
      : `Added ${co} to their invite. They'll see it when they open lynxr with that email.`;
    if (r.result === "already") return `They're already on ${co}.`;
    if (r.result === "cancelled") return "Invite cancelled.";
    if (r.result === "removed") return r.status === "accepted"
      ? `Removed from ${co}. Briefs you already sent stay with them until you unsend them.`
      : `${co} is off their invite. It stays open for their other brands.`;
  }
  switch (r?.reason) {
    case "left": return "They left the Lynx roster. Ask Lynx Media Group to invite them again.";
    case "cap": return `That's ${Number(r.cap) || CM_CREW_CAP} invites in the last 24 hours, the most for one day. Try again tomorrow, or ask Lynx Media Group.`;
    case "too_long": return "This creator has too many brands for one more. Ask Lynx Media Group.";
    case "bad_email": return "That doesn't look like an email address.";
    case "not_cm": return `You're not on ${co} any more, so you can't change its creators.`;
    case "not_yours": return `This creator isn't on ${co} any more.`;
    case "gone": return "This creator isn't on the roster any more.";
    case "busy": return "Someone else just changed this creator. Try again.";
    case "no_brand": return "This company has no name to invite under. Ask Lynx Media Group.";
    case "missing": return "Adding creators isn't switched on yet. Lynx Media Group can invite them for you.";
    default: return "Couldn't do that. Check the connection and try again.";
  }
}

/** The send panel's "Go to Creators": the Creators tab, with the invite form open on this company. */
function cmGotoCreators(clientId) {
  CM_CREW_FOR = cmCo(clientId) ? clientId : null;
  activateTab("tab-roster");   // rostLoad -> renderRoster -> cmCrewRepaint draws the tab; a form already there is used now
  cmCrewApplyFor();
}

/** Open the invite form on CM_CREW_FOR, when one is asked for and the form is on the page. */
function cmCrewApplyFor() {
  const form = document.getElementById("cm-inv-form");
  if (!CM_CREW_FOR || !form) return;
  const sel = document.getElementById("cm-inv-co");
  if (sel) { sel.value = CM_CREW_FOR; sel.dispatchEvent(new Event("change")); }
  CM_CREW_FOR = null;
  form.hidden = false;
  document.getElementById("cm-inv-open")?.setAttribute("aria-expanded", "true");
  document.getElementById("cm-inv-email")?.focus();
}

function cmCrewBodyHtml() {
  if (ROSTER === null && !ROSTER_ERR) {
    return `<div class="section rost-section"><div class="loader" role="status" aria-live="polite">${loaderMark()}
      <div class="loader-text"><div class="lbl">Loading creators…</div></div></div></div>`;
  }
  if (ROSTER_ERR) {
    return `<div class="section rost-section"><p class="note">Couldn't load the creators. <button type="button" class="ghost" id="cm-crew-retry">Try again</button></p></div>`;
  }
  const many = CM_CLIENTS.length > 1;
  const invite = !CM_CLIENTS.length ? ""
    : !CM_CAN_INVITE ? `<p class="note cm-crew-off">Adding creators here isn't switched on yet. Lynx Media Group can invite them for you.</p>`
    : `<button type="button" class="btn cm-inv-open" id="cm-inv-open" aria-expanded="false" aria-controls="cm-inv-form">Invite a creator</button>
    <form class="client-details cm-inv" id="cm-inv-form" hidden novalidate>
      <div class="ce-grid">
        ${many ? `<label class="ce-field"><span class="lbl">Client</span>
          <select id="cm-inv-co"><option value="">Choose a client</option>${CM_CLIENTS.map((c) =>
            `<option value="${escapeHtml(c.id)}">${escapeHtml(c.company)}</option>`).join("")}</select></label>` : ""}
        <label class="ce-field"><span class="lbl">Their email</span>
          <input type="email" id="cm-inv-email" autocomplete="off" maxlength="254" placeholder="them@example.com"></label>
        <label class="ce-field"><span class="lbl">Name (optional)</span>
          <input type="text" id="cm-inv-name" autocomplete="off" maxlength="80" placeholder="what you call them"></label>
      </div>
      <p class="lbl cm-inv-rule">Use the email they sign in to lynxr with, or will sign up with. lynxr doesn't email them: tell them yourself, and the invite pops up when they open lynxr.io.</p>
      <div class="bp-actions">
        <button type="submit" class="btn" id="cm-inv-go" disabled>${many ? "Invite" : `Invite to ${escapeHtml(CM_CLIENTS[0].company)}`}</button>
        <button type="button" class="ghost" id="cm-inv-cancel">Cancel</button>
      </div>
      <p class="bp-msg cb-msg" id="cm-inv-msg" role="status" aria-live="polite"></p>
    </form>`;
  return `${invite}
    <div class="section rost-section"><div class="sec-head"><h2>Creators</h2></div>
      <p class="lbl rost-where">Each client's creators are on its page in Clients.</p></div>`;
}

/** A CM's cards on a client's page: name, email, status, the CM's own companies this creator is on, one sentence, and
    ONE way off, for this client only (cm_remove_creator takes off only that company's brand). */
function cmCrewCardsHtml(rows, clientId) {
  const here = cmCo(clientId);
  const co = escapeHtml(here?.company || "");
  return `<div class="rost-cards">` + rows.map((r) => {
    const accepted = r.status === "accepted";
    const cos = cmCrewCos(r);
    const date = escapeHtml(String((accepted ? r.accepted_at : r.invited_at) || "").slice(0, 10));
    const who = escapeHtml(r.display_name || r.email);
    return `<article class="bcard rost-card cm-crew-card" data-email="${escapeHtml(r.email)}">
      <div class="bcard-main minw0">
        <div class="bcard-title">${who}</div>
        <div class="lbl">${escapeHtml(r.email)} · <span class="chip${accepted ? " good" : ""}">${accepted ? "accepted" : "invited"}</span>${date ? ` · ${date}` : ""}</div>
        <div class="rost-brands">${cos.map((c) => `<span class="chip cb-brand-chip">${escapeHtml(c.company)}</span>`).join("")}</div>
        <p class="rost-state">${accepted ? `Accepted. You can send them ${escapeHtml(cmAnd(cos.map((c) => c.company)))} briefs.` : "Invited. They'll see it when they open lynxr with this email."}</p>
      </div>
      ${CM_CAN_INVITE && here ? `<div class="cm-crew-rms"><button type="button" class="ghost danger cm-crew-rm" data-client="${escapeHtml(here.id)}"
        aria-label="${accepted ? `Remove ${who} from ${co}` : `Cancel the invite for ${who} to ${co}`}">${accepted ? "Remove" : "Cancel invite"}</button></div>` : ""}
    </article>`;
  }).join("") + `</div>`;
}

/** Draw a CM's Creators tab (renderRoster calls this in CM mode). Once the form is on the page nothing here changes with
    the roster, and redrawing it would wipe a typed invite, so a re-read leaves it alone. */
function cmCrewRepaint() {
  const host = document.getElementById("roster-host");
  if (!CM_MODE || CM_MANAGER || !host) return;
  if (document.getElementById("cm-inv-form") && CM_CAN_INVITE && ROSTER !== null) return;
  host.innerHTML = `<div id="cm-crew">${cmCrewBodyHtml()}</div>`;
  bindCmCrew(document.getElementById("cm-crew"));
}

function bindCmCrew(box) {
  if (!box) return;
  document.getElementById("cm-crew-retry")?.addEventListener("click", () => rostLoad());
  const open = document.getElementById("cm-inv-open");
  const form = document.getElementById("cm-inv-form");
  const sel = document.getElementById("cm-inv-co");
  const email = document.getElementById("cm-inv-email");
  const name = document.getElementById("cm-inv-name");
  const go = document.getElementById("cm-inv-go");
  const chosen = () => cmCo(sel ? sel.value : CM_CLIENTS[0]?.id);
  const ready = () => { const v = String(email?.value || "").trim(); return !!chosen() && v.length <= 254 && ROST_EMAIL_RE.test(v); };
  const paintGo = () => {
    if (!go) return;
    go.disabled = !ready();
    const c = chosen();
    go.textContent = c ? `Invite to ${c.company}` : "Invite";
  };
  const setOpen = (on) => {
    if (!form) return;
    form.hidden = !on;
    open?.setAttribute("aria-expanded", String(on));
    if (on) (sel && !sel.value ? sel : email)?.focus(); else open?.focus();
  };
  open?.addEventListener("click", () => setOpen(true));
  // Cancel discards what was typed and chosen; Escape only hides the form (the brief composer's rule).
  document.getElementById("cm-inv-cancel")?.addEventListener("click", () => {
    if (email) email.value = "";
    if (name) name.value = "";
    if (sel) sel.value = "";
    paintGo();
    setOpen(false);
  });
  form?.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); setOpen(false); } });
  email?.addEventListener("input", paintGo);
  sel?.addEventListener("change", paintGo);
  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const client = chosen();
    if (!ready()) {
      cbMsg(document.getElementById("cm-inv-msg"),
        client ? cmCrewSay({ ok: false, reason: "bad_email" }, client.company) : "Choose a client first.", "bad", true);
      return;
    }
    go.disabled = true;
    let r;
    try {
      r = await sbFetch("/rest/v1/rpc/cm_invite_creator", { method: "POST",
        body: JSON.stringify({ p_client: client.id, p_email: email.value.trim().toLowerCase(), p_name: name.value.trim() }) });
    } catch (ex) {
      r = { ok: false, reason: cbError(ex) === "missing" ? "missing" : "other" };
    }
    if (r?.ok) {
      email.value = "";
      name.value = "";
      await rostLoad();   // redraws the open client page (repaintClientCrew); cmCrewRepaint leaves this form alone
    }
    // The new card is on the client's page, not on this tab (plan agency-creators-in-client-folders.md).
    cbMsg(document.getElementById("cm-inv-msg"), cmCrewSay(r, client.company)
      + (r?.ok && r.result !== "already" ? ` Find them under ${client.company} in Clients.` : ""), r?.ok ? "good" : "bad", true);
    paintGo();
    if (r?.ok) document.getElementById("cm-inv-email")?.focus();
  });
  paintGo();
  cmCrewApplyFor();
}

/** A card's way off (on a client's page): the two-click armDelete, never a browser dialog. msgId: where to say it. */
function bindCmCrewList(list, msgId) {
  list?.querySelectorAll(".cm-crew-rm").forEach((btn) => {
    const email = btn.closest(".cm-crew-card")?.dataset.email;
    const clientId = btn.dataset.client;
    armDelete(btn, "Remove", async () => {
      btn.disabled = true;
      const company = cmCo(clientId)?.company;
      let r;
      try {
        r = await sbFetch("/rest/v1/rpc/cm_remove_creator", { method: "POST",
          body: JSON.stringify({ p_client: clientId, p_email: email }) });
      } catch (ex) {
        r = { ok: false, reason: cbError(ex) === "missing" ? "missing" : "other" };
      }
      if (r?.ok || r?.reason === "not_yours" || r?.reason === "gone") await rostLoad();
      else btn.disabled = false;
      cbMsg(document.getElementById(msgId), cmCrewSay(r, company), r?.ok ? "good" : "bad", !r?.ok);
    });
  });
}

function renderClientPage(host, client) {
  if (CM_MODE) { renderCmClientPage(host, client); return; }   // CM and manager: no Edit brand, Details or suggested videos
  // Briefs are stored newest-first and numbered oldest-first so "Brief 1" is
  // where the client started — cbBriefItems keeps that numbering.
  host.innerHTML = `
    <nav class="crumbs" aria-label="Breadcrumb">
      <button type="button" class="crumb-link" id="cl-back">Clients</button>
      <span class="crumb-sep">\u203a</span>
      <span class="crumb-here">${escapeHtml(client.company)}</span>
    </nav>
    <div class="page-head cl-head">
      <div class="minw0">
        <div class="bcard-title">${escapeHtml(client.company)}</div>
        <div class="lbl">${escapeHtml(client.niche || "All niches")}${client.ctx?.audience ? " \u00b7 " + escapeHtml(client.ctx.audience) : ""}</div>
      </div>
      ${/* New brief sits in the head (cofounder, 2026-09-28: the briefs are what you open a client for).
            The SAME button the Briefs section carried \u2014 id, classes and aria unchanged \u2014 so
            bindBriefsSection wires it exactly as before and it still opens #cb-compose below. */""}
      <button type="button" class="lib-plus" id="cb-new" aria-expanded="false" aria-controls="cb-compose"
        title="New brief from inspiration links" aria-label="New brief from inspiration links">${CB_ICON.plus}<span class="lib-plus-txt" aria-hidden="true">New brief</span></button>
      <button type="button" class="ghost" id="cl-brand" aria-expanded="false" aria-controls="cl-brand-box">Edit brand</button>
      <button type="button" class="ghost" id="cl-details" aria-expanded="false">Details</button>
    </div>
    ${clientDetailsHtml(client)}
    ${clientBrandBoxHtml(client)}

    ${/* Every brief, both kinds, in one list — see briefsSectionHtml. FIRST under the head
          (cofounder, 2026-09-28: "most of the time I'll want to access the briefs as the first
          thing"); only its placement changed. */""}
    ${briefsSectionHtml(client)}

    ${/* Its creators, right under its briefs (owner, 2026-10-31: "if I were to click on Chloe, I see all the Chloe
          creators within that folder"). See clientCrewHtml. */""}
    ${clientCrewHtml(client)}

    ${suggestionsBoxHtml(client)}

    ${SHOW_BLUEPRINTS ? blueprintsBoxHtml(client) : ""}
`;

  if (SHOW_BLUEPRINTS) bindBlueprints(host, client);
  bindSuggestions(host, client);
  bindClientBrand(host, client);
  bindBriefsSection(host, client);
  clientCrewOpened(client);
  document.getElementById("cl-back").addEventListener("click", () => {
    CLIENT_VIEW = null; BRIEF_VIEW = null; CAMPAIGN_VIEW = null; renderBriefs();
  });
  const detBtn = document.getElementById("cl-details");
  detBtn?.addEventListener("click", () => {
    const panel = document.getElementById("cl-details-box");
    const open = panel.hasAttribute("hidden");
    panel.toggleAttribute("hidden", !open);
    detBtn.setAttribute("aria-expanded", String(open));
    detBtn.textContent = open ? "Hide details" : "Details";
  });
  // Brief cards (both kinds) and the section's + are wired in bindBriefsSection.
}

/** The expanded body of a script card: player, stats, tags, the tailored
    script, and this slot's tracked posts — everything in one place. */
function scriptDetailHtml(rec, client, i) {
  const row = rec.items[i];
  const s = agScriptFor(row, rec.ctx, i);   // with this item's saved line edits, if any
  const er = row.engagement_rate ? parseFloat(row.engagement_rate).toFixed(2) + "%" : "—";
  const href = safeUrl(row.url);
  const stat = (v, l) => `<div class="metric"><div class="m-val">${v}</div><div class="m-lbl">${l}</div></div>`;
  // AGENCY SCRIPT LOOK (2026-09-15): the creator's script markup; the video docks right as "The original".
  return `
    <div class="card-detail">
      <div class="ref-split">
      <div class="ref-main cd-info">
        <p class="modal-title">${escapeHtml(row.title || "(no caption)")}</p>
        <p class="lbl">${escapeHtml(row.creator || "—")} · ${escapeHtml(row.platform || "")} · ${escapeHtml(row.data_source || "")}
          ${href ? ` · <a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">open ↗</a>` : ""}</p>
        <div class="metrics modal-metrics">
          ${stat(compact(views(row)), "Views")}${stat(compact(+row.likes || 0), "Likes")}
          ${stat(compact(+row.comments || 0), "Comments")}${stat(er, "ER")}
        </div>
        <div class="chips">
          ${["format_type", "hook_pattern", "niche_category", "target_audience"]
            .map((d) => row[d] ? `<span class="chip">${escapeHtml(row[d])}</span>` : "").join("")}
        </div>
        <div class="vscript">${agScriptBodyHtml(s, { ag: "br", id: String(i) })}
        </div>
        <div class="cd-controls">
          <button type="button" class="ghost cd-prev" ${i === 0 ? "disabled" : ""}>← Script ${i}</button>
          <button type="button" class="ghost cd-copy">Copy script</button>
          <button type="button" class="ghost cd-close">Collapse</button>
          <button type="button" class="ghost cd-next" ${i === rec.items.length - 1 ? "disabled" : ""}>Script ${i + 2} →</button>
        </div>
      </div>
      <details class="bp-item ref-panel ag-original" open>
        <summary><span class="bp-caret" aria-hidden="true">▸</span><span class="bp-name">The original</span></summary>
        <div class="bp-body"><div class="ref-dock">${frameHtml(row).replace('class="vframe ', 'class="vframe viewer-player ')}</div></div>
      </details>
      </div>
    </div>`;
}

/** The week dashboard: the graph is the hero; the 10 scripts support it. */
/** The brief's script cards: one per video, expandable into the full player,
    tags, and tailored script. */
function briefScriptsHtml(rec, client) {
  const cards = rec.items.map((it, i) => {
    const expanded = BRIEF_VIEW && BRIEF_VIEW.expanded === i;
    return `<div class="fmt-card expandable${expanded ? " expanded" : ""}" data-idx="${i}">
      <div class="fmt-head" role="button" tabindex="0" title="${expanded ? "Collapse" : "Expand for the script, video, and details"}">
        <strong>${i + 1}. ${escapeHtml(it.format_type || "\u2014")} \u00d7 ${escapeHtml(it.hook_pattern || "\u2014")}</strong>
        <span class="fmt-head-right"><span class="lbl">${compact(views(it))} views</span><span class="caret">${expanded ? "\u25be" : "\u25b8"}</span></span>
      </div>
      ${expanded ? scriptDetailHtml(rec, client, i) : ""}
    </div>`;
  }).join("");
  return `<div class="section"><h2>Scripts <span class="pill">${rec.items.length}</span></h2>
    <div class="fmt-grid">${cards}</div></div>`;
}

function renderBriefViewer(host, rec, client) {
  // briefs are newest-first, so a lower index is a later week
  const total = client.briefs.length;
  const idx = client.briefs.findIndex((b) => b.id === rec.id);
  /* THE BRIEF AS IT IS NOW, read fresh on every call. `rec` is this render's copy and goes stale after
     the first in-place line edit (those write to a fresh loadClients() list and redraw only the
     script), so building from `rec` sent the pre-edit version — that was a bug in Send too. */
  const sendDoc = () => {
    const c = loadClients().find((x) => x.id === client.id) || client;
    return briefSendDoc((c.briefs || []).find((b) => b.id === rec.id) || rec, c);
  };
  if (BRIEF_VIEW.expanded != null)
    BRIEF_VIEW.expanded = Math.max(0, Math.min(BRIEF_VIEW.expanded, rec.items.length - 1));
  host.innerHTML = `
    <nav class="crumbs" aria-label="Breadcrumb">
      <button type="button" class="crumb-link" id="bv-clients">Clients</button>
      <span class="crumb-sep">\u203a</span>
      <button type="button" class="crumb-link" id="bv-back">${escapeHtml(client?.company || "Back")}</button>
      <span class="crumb-sep">\u203a</span>
      <span class="crumb-here">Brief ${total - idx}</span>
      <div class="spacer"></div>
      <button type="button" class="ghost week-arrow" id="wk-prev" ${idx >= total - 1 ? "disabled" : ""}
        title="${idx >= total - 1 ? "No earlier brief" : "Earlier brief"}">\u2190</button>
      <button type="button" class="ghost week-arrow" id="wk-next" ${idx <= 0 ? "disabled" : ""}
        title="${idx <= 0 ? "No later brief" : "Later brief"}">\u2192</button>
    </nav>
    <div class="page-head">
      <div class="minw0">
        <div class="bcard-title">Brief ${total - idx} <span class="pill">${total - idx} of ${total}</span></div>
        <div class="lbl">${escapeHtml(rec.company)} \u00b7 ${escapeHtml((rec.createdAt || "").slice(0, 10))}</div>
      </div>
      <div class="cb-export">
        ${cbSendToggleHtml("brief", rec.id, !rec.items.length)}
      </div>
    </div>
    <p class="bp-msg cb-msg" id="bv-send-msg" role="status" aria-live="polite"></p>
    <div id="cb-send-wrap">${cbSendPanelHtml("brief", rec.id, [client?.company, rec.company])}${cbSentListHtml("brief", rec.id, sendDoc)}</div>
    ${cbSendShowsFiles("brief", rec.id) ? "" : bfSectionHtml("brief", rec.id)}

    ${briefScriptsHtml(rec, client)}`;

  cbBindSend(host, "brief", rec.id, sendDoc,
    () => { if (BRIEF_VIEW?.id === rec.id) renderBriefsKeepScroll(); }, "bv-send-msg");
  if (ROSTER === null && !ROSTER_ERR) rostLoad();
  agEnsureSent("brief", rec.id, () => { if (BRIEF_VIEW?.id === rec.id) renderBriefsKeepScroll(); });
  bfBind(host, "brief", rec.id);   // file actions redraw only the files block — never this viewer

  document.getElementById("bv-back").addEventListener("click", () => { BRIEF_VIEW = null; CAMPAIGN_VIEW = null; renderBriefs(); });
  document.getElementById("bv-clients").addEventListener("click", () => {
    CLIENT_VIEW = null; BRIEF_VIEW = null; CAMPAIGN_VIEW = null; renderBriefs();
  });
  document.getElementById("wk-prev").addEventListener("click", () => {
    if (idx < total - 1) { BRIEF_VIEW = { id: client.briefs[idx + 1].id, expanded: null }; renderBriefs(); }
  });
  document.getElementById("wk-next").addEventListener("click", () => {
    if (idx > 0) { BRIEF_VIEW = { id: client.briefs[idx - 1].id, expanded: null }; renderBriefs(); }
  });



  const setExpanded = (idx) => {
    BRIEF_VIEW.expanded = idx;
    renderBriefs();
    if (idx != null) {
      const card = document.querySelector(`.fmt-card[data-idx="${idx}"]`);
      card?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  host.querySelectorAll(".fmt-card.expandable .fmt-head").forEach((head) => {
    const idx = Number(head.closest(".fmt-card").dataset.idx);
    const toggle = () => setExpanded(BRIEF_VIEW.expanded === idx ? null : idx);
    head.addEventListener("click", toggle);
    head.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
    });
  });

  const openIdx = BRIEF_VIEW.expanded;
  if (openIdx != null && rec.items[openIdx]) {
    const row = rec.items[openIdx];
    const detail = host.querySelector(".card-detail");
    detail?.querySelector(".cd-close")?.addEventListener("click", () => setExpanded(null));
    detail?.querySelector(".cd-prev")?.addEventListener("click", () => setExpanded(openIdx - 1));
    detail?.querySelector(".cd-next")?.addEventListener("click", () => setExpanded(openIdx + 1));
    /* LINE EDITS in the brief viewer are saved on the brief's own item (items[i].editedBeats, and
       editedHook / editedCta beside it), inside the client record, so they sync like the rest of
       the brief. Read the record fresh each time:
       `rec` and `row` are the render's copies and go stale after the first edit. */
    const liveRec = (list = loadClients()) =>
      list.find((c) => c.id === client.id)?.briefs?.find((b) => b.id === rec.id) || null;
    const vscript = detail?.querySelector(".vscript");
    const syncRevert = (on) => {
      const ctrls = detail?.querySelector(".cd-controls");
      let btn = ctrls?.querySelector(".cd-revert");
      if (!on) { btn?.remove(); return; }
      if (!ctrls || btn) return;
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ghost cd-revert";
      btn.textContent = "Revert edits";
      btn.title = "Discard the line edits and show the script as written";
      (ctrls.querySelector(".cd-copy") || ctrls.firstElementChild)?.after(btn);
      // Throws every edit on this script away, so it is armed, like delete (no confirm()).
      armDelete(btn, "Revert edits", () => {
        const fresh = loadClients();
        const it = liveRec(fresh)?.items?.[openIdx];
        if (it) { delete it.editedBeats; delete it.editedHook; delete it.editedCta; persistClients(fresh); }
        drawScript();
      });
    };
    const drawScript = () => {
      const r = liveRec();
      const it = r?.items?.[openIdx];
      if (!it || !vscript) { renderBriefs(); return; }
      vscript.innerHTML = agScriptBodyHtml(agScriptFor(it, r.ctx, openIdx), { ag: "br", id: String(openIdx) });
      wireScript();
      bfRepaint("brief", rec.id);                  // its files-on-beats rows, and the files block's lines
      syncRevert(agItemEdited(it));
    };
    const wireScript = () => agWireInlineEdit(vscript, () => ({
      read: () => {
        const r = liveRec();
        const it = r?.items?.[openIdx];
        return it ? agScriptFor(it, r.ctx, openIdx).beats : null;
      },
      write: (beats) => {
        const fresh = loadClients();
        const it = liveRec(fresh)?.items?.[openIdx];
        if (!it) throw new Error("gone");
        it.editedBeats = beats;
        persistClients(fresh);
      },
      readTop: (field) => {
        const r = liveRec();
        const it = r?.items?.[openIdx];
        return it ? agTopOf(agScriptFor(it, r.ctx, openIdx), field) : null;
      },
      writeTop: (field, val) => {
        const fresh = loadClients();
        const r = liveRec(fresh);
        const it = r?.items?.[openIdx];
        if (!it || (field !== "hook" && field !== "cta")) throw new Error("gone");
        it[field === "hook" ? "editedHook" : "editedCta"] = agTopStored(agScriptFor(it, r.ctx, openIdx), field, val);
        persistClients(fresh);
      },
      saved: () => { agMarkEdited(vscript.querySelector(".bp-heading")); syncRevert(true); bfRepaint("brief", rec.id); },
      repaint: drawScript,   // the script only: redrawing the card would stop a playing video
    }));
    wireScript();
    syncRevert(agItemEdited(row));
    detail?.querySelector(".cd-copy")?.addEventListener("click", async (e) => {
      const r = liveRec();
      const sc = agScriptFor(r?.items?.[openIdx] || row, r ? r.ctx : rec.ctx, openIdx);
      try {
        await navigator.clipboard.writeText(
          [sc.heading, sc.hook ? `Hook: \u201c${sc.hook}\u201d` : "", ...sc.beats, sc.cta].filter(Boolean).join("\n"));
        e.target.textContent = "Copied ✓";
      } catch {}
    });
    const play = detail?.querySelector(".vplay");
    if (play) play.addEventListener("click", () => playInFrame(detail.querySelector(".viewer-player"), row));
    fillTikTokThumbs([row]);
  }
}

function confidenceOf(n) {
  if (n >= 25) return { label: "Strong", cls: "strong" };
  if (n >= 12) return { label: "Moderate", cls: "" };
  return { label: "Thin data", cls: "" };
}

/** Build up to 10 ranked plays, ranked by a source-normalised performance index.
 *
 *  Raw view counts are NOT comparable across sources: Medceptor UGC posts run in
 *  the hundreds while scraped viral TikToks run in the hundreds of thousands.
 *  Ranking on raw views would just rediscover "TikTok has more views". So each
 *  video is scored against the median of ITS OWN source — index 1.00 = typical
 *  for where it came from — and segments are ranked on the median of that.
 */
function buildPlays(pool) {
  // Comparison group = source × platform (see the shelf ranking above).
  const srcKey = (r) => (r.data_source || "?") + "|" + (r.platform || "?");
  const bySource = new Map();
  for (const r of pool) {
    // 0 views almost always means "the platform never told us", not "nobody
    // watched it" — yt-dlp returns no view count for Instagram Reels at all, so
    // every creator-submitted Reel lands as 0. Averaging those zeros in
    // collapses the group's median to 0, the `|| 1` fallback below takes over,
    // and any row in that group that DOES carry real views is then scored as
    // its RAW view count: one Reel indexes at ~80,000 while every correctly
    // normalised row sits near 1.00, and it owns the entire shelf. So the
    // median is taken over measured rows only. Unmeasured rows still score 0
    // and rank last, which is the honest answer for "we don't know".
    if (views(r) <= 0) continue;
    const s = srcKey(r);
    if (!bySource.has(s)) bySource.set(s, []);
    bySource.get(s).push(views(r));
  }
  const srcMedian = new Map([...bySource].map(([s, vs]) => [s, median(vs) || 1]));
  const relative = (r) => views(r) / (srcMedian.get(srcKey(r)) || 1);

  const plays = [];
  const seen = new Set();

  const push = (kind, format, hook, rows) => {
    const key = `${format}|${hook}`;
    if (seen.has(key)) return;
    seen.add(key);
    plays.push({
      kind, format, hook, n: rows.length,
      med: median(rows.map(views)),
      index: median(rows.map(relative)),
      examples: [...rows].sort((a, b) => relative(b) - relative(a)).slice(0, 3),
    });
  };

  // 1. format x hook combos
  const combos = new Map();
  for (const r of pool) {
    const f = r.format_type || "Other", h = r.hook_pattern || "Other";
    const k = f + "|" + h;
    if (!combos.has(k)) combos.set(k, []);
    combos.get(k).push(r);
  }
  const comboList = [...combos.entries()]
    .filter(([, rs]) => rs.length >= MIN_N_COMBO)
    .map(([k, rs]) => ({ k, rs, idx: median(rs.map(relative)) }))
    .sort((a, b) => b.idx - a.idx);
  for (const c of comboList) {
    const [f, h] = c.k.split("|");
    push("combo", f, h, c.rs);
    if (plays.length >= 10) break;
  }

  // 2. fill remaining slots with strong single-dimension plays
  if (plays.length < 10) {
    const single = (key, otherLabel) => {
      const m = new Map();
      for (const r of pool) {
        const v = r[key] || "Other";
        if (!m.has(v)) m.set(v, []);
        m.get(v).push(r);
      }
      return [...m.entries()]
        .filter(([, rs]) => rs.length >= MIN_N_SINGLE)
        .map(([v, rs]) => ({ v, rs, idx: median(rs.map(relative)) }))
        .sort((a, b) => b.idx - a.idx);
    };
    for (const f of single("format_type")) {
      if (plays.length >= 10) break;
      push("format", f.v, "Any hook", f.rs);
    }
    for (const h of single("hook_pattern")) {
      if (plays.length >= 10) break;
      push("hook", "Any format", h.v, h.rs);
    }
  }

  return { plays: plays.slice(0, 10).sort((a, b) => b.index - a.index) };
}

let BRIEF_CTX = null;  // {brand, feats, audience} from the last site read, used in play cards

/** Brand loader: the mark's two blades counter-rotate and keep converging —
    the logo's own "data converging into insight" gesture, used while we read
    the client's site and match it against the database. Stages are advanced
    at real transition points, not on a timer, so the text never lies. */
function showLoader(host, hostname) {
  host.innerHTML = `
    <div class="loader" role="status" aria-live="polite">
      ${loaderMark()}
      <div class="loader-text">
        <div class="loader-stage" id="loader-stage">${hostname ? `Reading ${escapeHtml(hostname)}` : "Preparing"}</div>
        <div class="lbl loader-sub">matching the client against ${fmt(ALL.length)} videos</div>
      </div>
    </div>`;
  return {
    stage(text) {
      const el = document.getElementById("loader-stage");
      if (el) el.textContent = text;
    },
  };
}

async function renderBrief(rawUrl) {
  const host = document.getElementById("brief-out");
  const hasUrl = String(rawUrl || "").trim().length > 0;
  const url = hasUrl ? normalizeClientUrl(rawUrl) : null;
  const field = document.getElementById("client-url");
  if (hasUrl && !url) {
    host.innerHTML = `<div class="warn" id="client-url-err" role="alert">That doesn't look like a website address. Try something like
      <code>clientsite.com</code> — or leave it empty and fill in the client details by hand.</div>`;
    markInvalid(field, "client-url-err");
    field?.focus(); field?.select();
    return;
  }
  clearInvalid(field);

  let analysis = null, failReason = null;
  const loader = showLoader(host, url ? new URL(url).hostname : "");
  if (url) {
    try {
      const read = await readClientSite(url);
      loader.stage("Detecting niche, features, and audience");
      await new Promise((r) => setTimeout(r, 60));   // let the stage paint
      analysis = analyzeSite(read, url);
      analysis.title = read.title;
      analysis.description = read.description;
      analysis.via = read.via;
      loader.stage("Matching formats that perform in this niche");
      await new Promise((r) => setTimeout(r, 60));
    } catch (e) {
      failReason = e.message || "unreachable";
    }
  }

  const urlGuess = inferNiche(rawUrl);
  const chosen = analysis?.niche || urlGuess.niche || "";
  BRIEF_CTX = analysis ? { brand: analysis.brand, feats: analysis.feats, audience: analysis.audience } : null;
  CART = new Map();   // a new client = a fresh brief
  DRAFT_EDITS = new Map();

  const status = analysis
    ? `<div class="site-card">
        <div class="site-head">
          <strong>${escapeHtml(analysis.title || analysis.brand)}</strong>
          <span class="lbl">read ${fmt(analysis.words)} words via ${escapeHtml(analysis.via)}</span>
        </div>
        ${analysis.description ? `<p class="site-desc">${escapeHtml(analysis.description)}</p>` : ""}
        ${!analysis.confident && analysis.nicheRunnerUp ? `
          <div class="lbl mt8">Could also be ${escapeHtml(analysis.nicheRunnerUp)} — check the niche in the details below.</div>` : ""}
      </div>`
    : hasUrl
      ? `<div class="warn">Couldn't read the site (${escapeHtml(failReason || "unknown")}) — it may block
          automated readers. Fill in the client details below and everything still works.</div>`
      : `<div class="note mt14">No URL — fill in the client details below.</div>`;

  // Manual client details: prefilled when the read worked, blank when it didn't.
  // This is the fallback for sites that block scraping AND the correction surface
  // when detection is wrong — Apply re-tailors every script.
  const niches = [...new Set(ALL.map((r) => r.niche_category).filter(Boolean))].sort();
  const audiences = [...new Set(ALL.map((r) => r.target_audience).filter(Boolean))].sort();
  // What was typed before wins over what the reader found, and survives a reload. `??`, not `||`:
  // a field the user deliberately cleared stays cleared.
  const draft = loadClientDraft();
  const draftNiche = draft.niche ?? chosen;
  host.innerHTML = status + `
    <div class="client-editor" id="client-editor">
      <div class="ce-head">
        <h3 class="ce-title">Client details</h3>
        <div class="chips" id="ce-chips"></div>
        <button type="button" class="ghost ce-toggle" id="ce-toggle">Edit</button>
      </div>
      <div class="ce-body" id="ce-body">
      <div class="ce-grid">
        <label class="ce-field"><span class="lbl">Company name</span>
          <input type="text" id="ce-brand" value="${escapeHtml(draft.brand ?? analysis?.brand ?? "")}" placeholder="e.g. Medceptor"></label>
        <label class="ce-field"><span class="lbl">Niche</span>
          <select id="brief-niche">
            <option value="">Whole database (all niches)</option>
            ${niches.map((n) => `<option value="${escapeHtml(n)}"${n === draftNiche ? " selected" : ""}>${escapeHtml(n)}</option>`).join("")}
          </select></label>
        <label class="ce-field"><span class="lbl">Target audience</span>
          <select id="ce-audience">
            <option value="">Not sure</option>
            ${audiences.map((a) => `<option value="${escapeHtml(a)}"${a === (draft.audience ?? analysis?.audience) ? " selected" : ""}>${escapeHtml(a)}</option>`).join("")}
          </select></label>
        <label class="ce-field ce-wide"><span class="lbl">Features / selling points (comma-separated — these get written into the scripts)</span>
          <input type="text" id="ce-feats" value="${escapeHtml(draft.feats ?? (analysis?.feats || []).join(", "))}"
            placeholder="e.g. NCLEX practice questions, case walkthroughs, study planner"></label>
        <div class="ce-field ce-wide"><span class="lbl">Target avatar — who these videos are for (all four shape the ranking)</span>
          <div class="ce-avatar-grid">
            <label class="ce-field"><span class="lbl">Core statistics</span>
              <textarea id="ce-av-stats" rows="2"
                placeholder="e.g. 20–24, 2nd-year nursing student, part-time hospital job, tight budget">${escapeHtml(draft.stats ?? BRIEF_CTX?.avatarParts?.stats ?? "")}</textarea></label>
            <label class="ce-field"><span class="lbl">Daily habits</span>
              <textarea id="ce-av-habits" rows="2"
                placeholder="e.g. studies after night shifts, lives on TikTok study hacks, flashcards on the bus">${escapeHtml(draft.habits ?? BRIEF_CTX?.avatarParts?.habits ?? "")}</textarea></label>
            <label class="ce-field"><span class="lbl">Deep personal goals</span>
              <textarea id="ce-av-goals" rows="2"
                placeholder="e.g. pass the NCLEX first try, land an ICU job, make family proud">${escapeHtml(draft.goals ?? BRIEF_CTX?.avatarParts?.goals ?? "")}</textarea></label>
            <label class="ce-field"><span class="lbl">Major problems</span>
              <textarea id="ce-av-problems" rows="2"
                placeholder="e.g. overwhelmed by content volume, fails practice tests, no study plan, burnout">${escapeHtml(draft.problems ?? BRIEF_CTX?.avatarParts?.problems ?? "")}</textarea></label>
          </div>
        </div>
      </div>
      <div class="ce-actions">
        <button type="button" class="btn" id="ce-apply">Apply — build the shelf</button>
        <button type="button" class="ghost" id="ce-save">Save client</button>
        <span class="lbl" id="ce-msg" role="status" aria-live="polite"></span>
      </div>
      </div>
    </div>
    <div id="brief-body"></div>`;

  const val = (id) => (document.getElementById(id)?.value ?? "");
  const readEditor = () => ({
    brand: val("ce-brand"), niche: val("brief-niche"), audience: val("ce-audience"), feats: val("ce-feats"),
    stats: val("ce-av-stats"), habits: val("ce-av-habits"), goals: val("ce-av-goals"), problems: val("ce-av-problems"),
  });
  const ctxFromEditor = () => {
    const brand = document.getElementById("ce-brand").value.trim();
    const feats = document.getElementById("ce-feats").value.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 8);
    const audience = document.getElementById("ce-audience").value || null;
    const avatarParts = {
      stats: document.getElementById("ce-av-stats").value.trim(),
      habits: document.getElementById("ce-av-habits").value.trim(),
      goals: document.getElementById("ce-av-goals").value.trim(),
      problems: document.getElementById("ce-av-problems").value.trim(),
    };
    // The joined text feeds the keyword matcher; the parts keep the form.
    const avatar = Object.values(avatarParts).filter(Boolean).join("\n");
    const niche = document.getElementById("brief-niche").value;
    // Campaign plan: these two numbers are what turn on the plan yardstick
    // (expected-range corridor, success pace, plan-based health) everywhere.
    BRIEF_CTX = (brand || feats.length || audience || avatar)
      ? { brand: brand || "the product", feats, audience, avatar, avatarParts }
      : BRIEF_CTX;
    saveClientDraft(readEditor());
    return niche;
  };
  const apply = () => {
    const niche = ctxFromEditor();
    // Collapse the editor into a one-line summary; Edit re-opens it.
    const chips = [
      BRIEF_CTX?.brand, niche || "All niches", BRIEF_CTX?.audience,
      BRIEF_CTX?.feats?.length ? `${BRIEF_CTX.feats.length} features` : null,
      BRIEF_CTX?.avatar ? "avatar set" : null,
    ].filter(Boolean);
    document.getElementById("ce-chips").innerHTML =
      chips.map((c) => `<span class="chip">${escapeHtml(c)}</span>`).join("");
    document.getElementById("client-editor").classList.add("collapsed");
    renderShelf(niche);
    document.getElementById("brief-body").scrollIntoView({ behavior: "smooth", block: "start" });
  };
  document.getElementById("ce-toggle").addEventListener("click", () => {
    document.getElementById("client-editor").classList.toggle("collapsed");
  });
  document.getElementById("ce-apply").addEventListener("click", apply);
  document.getElementById("brief-niche").addEventListener("change", apply);
  // Every keystroke is kept, so nothing is lost to a reload or to reading a site.
  let draftTimer;
  const editor = document.getElementById("client-editor");
  editor.addEventListener("input", () => {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => saveClientDraft(readEditor()), 400);
  });
  editor.addEventListener("change", () => saveClientDraft(readEditor()));
  // Save client: writes these details into the Clients tab on their own, with no brief attached,
  // and leaves the editor open. A brief saved later finds the same client by name and merges.
  document.getElementById("ce-save").addEventListener("click", () => {
    const d = readEditor();
    const msg = document.getElementById("ce-msg");
    if (!d.brand.trim()) {
      document.getElementById("ce-brand").focus();
      if (msg) msg.textContent = "Add a company name first.";
      return;
    }
    const niche = ctxFromEditor();
    const list = loadClients();
    findOrCreateClient(list, BRIEF_CTX?.brand || d.brand.trim(), BRIEF_CTX, niche);
    persistClients(list);
    if (msg) msg.textContent = `Saved — ${d.brand.trim()} is in the Clients tab.`;
  });
  if (analysis) {
    apply();   // read succeeded: collapse to summary and build the shelf
  } else {
    renderShelf(chosen);   // manual path: keep the editor open for filling in
  }
}


function initBrief() {
  const form = document.getElementById("brief-form");
  /* Clear-when-fixed: the warning goes the moment the address parses (or the
     box is emptied — empty is a valid brief, filled in by hand). */
  const field = document.getElementById("client-url");
  field.addEventListener("input", () => {
    if (field.value.trim() && !normalizeClientUrl(field.value)) return;
    if (clearInvalid(field)) document.getElementById("client-url-err")?.remove();
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try { await renderBrief(document.getElementById("client-url").value); }
    finally { btn.disabled = false; }
  });
}

// ---------- Campaign briefs ----------
// Agency batch campaign briefs (plan: ~/.claude/plans/agency-batch-campaign-brief.md).
// Paste 1-10 inspiration links for a client, get one editable format per link,
// written by the Fly worker's agency lane (pipeline/process_campaigns.py), then
// export a clean copy for creators. Staff only — lynxr_campaigns and
// lynxr_campaign_formats are gated on is_staff() (supabase/campaigns.sql).
//
// No daily spend cap here (owner decision 2026-09-14): agency work is metered
// under lynxr_costs.lane='agency' for visibility, but nothing in this app or
// the worker enforces a stop. The lane still never touches the creators' own
// 250/day breaker and always runs behind them in the queue.
//
// Everything here is prefixed cb/CB_ to avoid another SB_URL/say-style collision.

const CB_MAX_PASTE = 10;
const CB_MAX_FORMATS = 20;
const CB_POLL_MS = 5000;

let CAMPAIGN_VIEW = null;               // { id } when a campaign brief is open
let CB_CACHE = new Map();               // campaign id -> { campaign, formats, at }
let CB_LISTS = new Map();               // clientId -> { rows, at }
let CB_COUNTS = { map: null, error: false, at: 0 };   // clientId -> number of lynxr_campaigns rows, for the Clients list

// Sending: who a campaign/legacy brief has been sent to, and whether the send
// panel is open. Keyed by `${sourceKind}:${sourceId}` so campaign and legacy
// briefs share the cache without colliding. Populated lazily, the same
// pattern as CB_CACHE/CB_LOADING above.
let AG_SENT = new Map();                // key -> { rows, error } | undefined = not loaded
const AG_LOADING = new Set();           // keys in flight
const CB_SEND_OPEN = new Set();         // source ids with the send panel open
// What is ticked in an OPEN send panel, per source key. A repaint rebuilds the panel (the campaign
// poll, the roster arriving; dropping a file did too until 2026-09-25 — bfRepaint now redraws only
// the files block), and before 2026-09-24 that unticked everyone and left "Send to 0 creators".
// Cleared on close, Cancel and a successful send.
const CB_SEND_PICKS = new Map();         // key -> Set of creator_id
const agSentKey = (kind, id) => `${kind}:${id}`;

/** Loads (or reloads with force=true) who a source has been sent to. Silent
    on error — the failure is only surfaced from inside the send panel, via
    ROSTER_ERR, so a page that never opens it stays quiet. */
async function agEnsureSent(sourceKind, sourceId, onDone, force) {
  const key = agSentKey(sourceKind, sourceId);
  if (!force && (AG_SENT.has(key) || AG_LOADING.has(key))) return;
  if (force && AG_LOADING.has(key)) return;
  AG_LOADING.add(key);
  try {
    const rows = await agSentFor(sourceKind, sourceId);
    let posts = null;
    const ids = (rows || []).map((b) => b && b.id).filter(Boolean);
    if (ids.length) {
      try {
        const got = await sbFetch("/rest/v1/rpc/staff_brief_posts", { method: "POST", body: JSON.stringify({ p_briefs: ids }) });
        posts = Array.isArray(got) ? got : null;
      } catch { posts = null; }                   // the SQL not applied, or not staff: the section is simply not drawn
    }
    AG_SENT.set(key, { rows, error: null, posts });
  } catch (ex) {
    AG_SENT.set(key, { rows: [], error: cbError(ex) });
  } finally {
    AG_LOADING.delete(key);
    onDone?.();
  }
}

/** Classify a thrown sbFetch error into what the campaign UI can act on.
    sbFetch's Error message is `${status} ${body}` — see its definition above. */
function cbError(ex) {
  const msg = String(ex?.message || ex || "");
  if (/^404\b/.test(msg) || /PGRST205/.test(msg) || /does not exist/i.test(msg)) return "missing";
  if (/^40[13]\b/.test(msg) || /42501/.test(msg)) return "denied";
  return "other";
}

/** The campaign's brand_context shape, read off a lynxr_clients row. Every
    missing field is "" (features []) — never undefined, so brand_block-style
    rendering downstream never has to guard against it. */
function brandContextFromClient(c) {
  const ctx = c.ctx || {};
  const ap = ctx.avatarParts || {};
  return {
    name: ctx.brand || c.company || "",
    company: c.company || "",
    niche: c.niche || "",
    description: ctx.description || "",
    product: ctx.product || "",
    audience: ctx.audience || "",
    audienceNotes: ap.stats || "",
    painPoints: ap.problems || "",
    habits: ap.habits || "",
    goals: ap.goals || "",
    features: ctx.feats || [],
    valueProps: ctx.valueProps || "",
    tone: ctx.tone || "",
    cta: ctx.cta || "",
    site: ctx.site || "",
    notes: ctx.notes || "",
  };
}

/** The reverse of brandContextFromClient: a patch to MERGE into a client's ctx
    (never replace it — activeCreators/videosPerMonth/successViews30d and any
    other existing key must survive). `avatar` is the four avatarParts joined
    by "\n", in the same order renderBrief()'s apply() joins them, so the
    existing keyword matcher keeps working on campaign-sourced brand context. */
function brandContextToClientPatch(bc) {
  const avatarParts = {
    stats: bc.audienceNotes || "",
    problems: bc.painPoints || "",
    habits: bc.habits || "",
    goals: bc.goals || "",
  };
  const avatar = [avatarParts.stats, avatarParts.habits, avatarParts.goals, avatarParts.problems]
    .filter(Boolean).join("\n");
  return {
    niche: bc.niche || "",
    ctx: {
      brand: bc.name || "",
      description: bc.description || "",
      product: bc.product || "",
      audience: bc.audience || "",
      avatarParts,
      feats: (bc.features || []).slice(0, 8),
      valueProps: bc.valueProps || "",
      tone: bc.tone || "",
      cta: bc.cta || "",
      site: bc.site || "",
      notes: bc.notes || "",
      avatar,
    },
  };
}

/** Parse a pasted batch of links into one row per token, deduping within the
    paste and against `existingCanon` (a Set of canonUrl()s already on the
    campaign). Never throws on garbage input. */
function cbParseLinks(text, existingCanon = new Set()) {
  const seen = new Set();
  const tokens = String(text || "").split(/[\s,]+/).map((t) => t.trim()).filter(Boolean);
  return tokens.map((raw) => {
    const url = normalizeClientUrl(raw);
    if (!url) return { raw, url: null, plat: null, ok: false, why: "not a link" };
    const host = hostOf(url);
    if (host === "youtube.com" || host === "youtu.be") {
      return { raw, url, plat: null, ok: false, why: "youtube" };
    }
    const plat = platformOf(url);
    if (!plat) return { raw, url, plat: null, ok: false, why: "not supported" };
    const key = canonUrl(url);
    if (seen.has(key) || existingCanon.has(key)) return { raw, url, plat, ok: false, why: "duplicate" };
    seen.add(key);
    return { raw, url, plat, ok: true, why: "" };
  });
}

/** The current, editable view of one format: the worker's generated script
    with any staff edits layered on top. */
function cbView(f) {
  return { ...(f.script || {}), ...(f.edited || {}) };
}

/** Every need a format prints, the agency's own first (staff_needs, never touched by a regeneration),
    then lynxr's (cbView(f).needs) minus any the agency already wrote. The ONE list the card, the PDF,
    the plain-text copy and the send-to-creators doc all use. */
function cbNeedsAll(f) {
  const own = (Array.isArray(f.staff_needs) ? f.staff_needs : []).map((s) => String(s).trim()).filter(Boolean);
  const seen = new Set(own.map((s) => s.toLowerCase()));
  const gen = (cbView(f).needs || []).map((s) => String(s).trim()).filter((s) => s && !seen.has(s.toLowerCase()));
  return [...own, ...gen];
}
/** [bracketed slots] left in what staff and creators read. Same pattern as pipeline/script_checks.py
    _SLOT — keep the two in step. */
const CB_SLOT_RE = /\[[^\]]{3,80}\]/g;
function cbSlotCount(v) {
  const beats = v.beats || [];
  const text = [v.hook, v.caption, ...beats.map((b) => b.say), ...beats.map((b) => b.show)]   // no CTA is drawn
    .map((x) => String(x || "")).join(" ");
  return (text.match(CB_SLOT_RE) || []).length;
}
/** "Kept exactly": a finished format by the version on screen (verbatim_script marks it), anything
    still working or failed by what it will be made as. */
const cbIsExact = (f) => (f.status === "done" ? !!f.script?.verbatim : f.script_mode === "verbatim");
/* A FORMAT WRITTEN FROM SCRATCH (owner, 2026-10-13: "a feature where I don't need to drop in an example video ...
   make it like a google doc where I can just write out the script as a blank canvas"; plan
   ~/.claude/plans/agency-note-images-and-scratch-formats.md). Made by the writer (cbWriteCreate): source_url "" (the
   column is NOT NULL, so the empty string IS the marker), status "done" from birth, job "script", no source, no
   analysis. Nothing about it is for the worker: pipeline/campaign_queue.py never claims a row without a source_url,
   and supabase/scratch_formats.sql (once run) refuses any status but "done" for one. It has no original, so no player,
   no Original times and no regenerate; everything else a format has (title, hook, needs, setup, beats, notes, images,
   files on beats, CTA, caption, send, PDF, copy) works the same. */
const cbIsScratch = (f) => !!f && !String(f.source_url ?? "").trim();
/** Puts back any format written from scratch that is not "done": a tab still running app.js from before this change
    showed Regenerate on one, and until supabase/scratch_formats.sql is run nothing stops that. The worker never
    touches such a row, so it would sit "waiting" for ever; this sets it done again, its words untouched. Called on
    every load and poll. */
function cbHealScratch(formats) {
  for (const f of formats || []) {
    if (!cbIsScratch(f) || f.status === "done") continue;
    const body = { status: "done", job: "script", phase: "", attempts: 0, retry_at: null, claimed_at: null,
      claimed_by: "", error_kind: "", error_detail: "", regen_note: "" };
    Object.assign(f, body);
    cbPatchFormat(f.id, body).catch(() => {});
  }
}

/* ===== BEATS AND "THE ORIGINAL" PLAY TOGETHER (owner, 2026-10-05: "why is the video and the lines of what to
   do/say/show not going together") — plan ~/.claude/plans/lynxr-agency-beat-sync.md.
   A beat's `t` is the NEW video's planned time. Where the beat sits in the original is `orig` ("8-12s", the
   original's own seconds): written with the script by the worker (process_campaigns.py rule 17), by
   pipeline/backfill_beat_orig.py for older formats, or typed in the editor's "Original" field. A beat with no
   `orig` is not linked — it never lights and moves nothing — because lighting the wrong moment is worse than
   lighting none. Never fall back to `t`. */
const CB_PLAY_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>`;
const CB_ORIG_RE = /^\s*(\d+:\d{1,2}(?:\.\d+)?|\d+(?:\.\d+)?)\s*s?\s*(?:(?:[-–—]|to)\s*(\d+:\d{1,2}(?:\.\d+)?|\d+(?:\.\d+)?)\s*s?\s*)?$/;
const cbTok = (x) => (x.includes(":") ? Number(x.split(":")[0]) * 60 + Number(x.split(":")[1]) : Number(x));
/** { s, e } seconds, or null. Same rules as process_campaigns.py norm_orig (a lone start gets 2s). */
function cbOrigParse(str) {
  const m = CB_ORIG_RE.exec(String(str ?? ""));
  if (!m) return null;
  const s = cbTok(m[1]);
  const e = m[2] != null && cbTok(m[2]) > s ? cbTok(m[2]) : s + 2;
  return Number.isFinite(s) && Number.isFinite(e) ? { s, e } : null;
}
const cbSecs = (x) => { const r = Math.round(x * 10) / 10; return Number.isInteger(r) ? String(r) : r.toFixed(1); };
/** What the editor stores: "8-12s" for anything parseable, the trimmed text otherwise (save refuses it). */
const cbOrigCanon = (str) => { const o = cbOrigParse(str); return o ? `${cbSecs(o.s)}-${cbSecs(o.e)}s` : String(str ?? "").trim(); };
const cbClock = (s) => { const n = Math.max(0, Math.floor(s)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`; };
/** A finished card's beat link: only with a playable clip, only from `orig`. */
const cbOrigOf = (b, f) => (f && f.clip ? cbOrigParse(b?.orig) : null);

function cbProgress(formats) {
  const total = formats.length;
  let ready = 0, failed = 0;
  for (const f of formats) {
    if (f.status === "done") ready++;
    else if (f.status === "error") failed++;
  }
  return { total, ready, failed, working: total - ready - failed };
}

/** Short present-tense words for a queued/running format card. */
function cbStateWords(f) {
  if (f.status === "queued") {
    if (f.retry_at && new Date(f.retry_at).getTime() > Date.now()) return "retrying soon";
    return f.job === "script" ? "analyzed — writing next" : "waiting";
  }
  if (f.status === "running") {
    if (f.phase === "reading") return "reading the video";
    if (f.phase === "analyzing") return "analyzing";
    if (f.phase === "writing") return "writing";
  }
  return "working";
}

// Agency wording — do NOT reuse CREATOR_NOTES (creator.js), which promises
// refunds against a creator's own allowance. Nothing here is refundable.
const CB_ERROR_TEXT = {
  off_platform: "lynxr reads TikTok and Instagram links only right now.",
  fetch_age: "This video is age-restricted, so it can't be opened.",
  fetch_private: "This video is private.",
  fetch_gone: "This video was deleted or made unavailable.",
  fetch_unreadable: "That link isn't a single video lynxr can read.",
  fetch_geo: "This video isn't available where lynxr's servers run.",
  fetch_bot: "The platform blocked the download.",
  fetch_generic: "The video couldn't be downloaded.",
  ai_ours: "The writing step failed on our side after several tries.",
  ai_content: "lynxr couldn't write a usable format from this video.",
  too_long: "This video is longer than lynxr works from.",
  verbatim_empty: "lynxr found no words or shots in this video to keep word for word.",
};
/* too_long names the video's length and the limit. The worker writes both onto `source`
   (process_campaigns.py; the limit is pipeline/video_limits.py MAX_SOURCE_SECONDS), so no
   limit is written here; the sentence above is only the fallback for a row without them. */
const cbErrorText = (kind, f) => {
  const d = Math.round(Number(f?.duration)), lim = Math.round(Number(f?.max_duration) / 60);
  if (kind === "too_long" && d > 0 && lim > 0) {
    return `This video is ${Math.floor(d / 60)}:${String(d % 60).padStart(2, "0")} — lynxr works from videos up to ${lim} minutes.`;
  }
  return CB_ERROR_TEXT[kind] || "Something went wrong with this format.";
};

const CB_LIGHT = "id,status,job,phase,attempts,retry_at,error_kind,retryable,updated_at";
const CB_FULL = CB_LIGHT + ",campaign_id,position,source_url,error_detail,regen_note,analysis,"
  + "script,script_prev,edited,internal_note,finished_at,cover:source->>cover,clip:source->>clip,"
  + "platform:source->>platform,duration:source->>duration,title:source->meta->>title,"
  + "max_duration:source->>maxDuration";
/* The 2026-10-04 columns (supabase/campaign_mode_needs.sql): script_mode ("keep it exactly") and
   staff_needs (the agency's own needs). null = not known yet, true = installed, false = not installed.
   The same probe-and-fall-back as sbFetchVideos' signal columns: a migration the owner has not run must
   never blank a campaign brief. NOT called `mode` — select=mode resolves to Postgres's mode(). */
let CB_COLS = null;
const CB_NEW_COLS = ",script_mode,staff_needs";
/* NOTES ON BEATS (supabase/beat_notes.sql; plan ~/.claude/plans/agency-beat-notes.md) are their own column with their
   own flag, probed beside CB_COLS and never instead of it: a database with one migration and not the other keeps
   whichever it has. null = not known yet, true = installed, false = not installed. */
let CB_NOTES = null;
const cbFullSel = () => CB_FULL + (CB_COLS === false ? "" : CB_NEW_COLS) + (CB_NOTES === false ? "" : ",beat_notes");
function cbColsMissing(ex) {
  const m = String(ex?.message || ex || "");
  return /\b(42703|PGRST204)\b/.test(m) && /script_mode|staff_needs/.test(m);
}
function cbNotesMissing(ex) {
  const m = String(ex?.message || ex || "");
  return /\b(42703|PGRST204)\b/.test(m) && /beat_notes/.test(m);
}
/** sbFetch a formats read with CB_FULL (+ the new columns while they may exist). pathFor(sel) -> path. */
async function cbSelFull(pathFor) {
  for (let tries = 0; ; tries++) {
    try {
      const rows = await sbFetch(pathFor(cbFullSel()));
      if (CB_COLS === null) CB_COLS = true;
      if (CB_NOTES === null) CB_NOTES = true;
      return rows;
    } catch (ex) {
      // Each missing migration drops its own columns once; a database missing both answers twice.
      if (tries < 2 && CB_COLS !== false && cbColsMissing(ex)) { CB_COLS = false; continue; }
      if (tries < 2 && CB_NOTES !== false && cbNotesMissing(ex)) { CB_NOTES = false; continue; }
      throw ex;
    }
  }
}
/** "yes" | "missing" | "error" — asked only before a write that needs the new columns. */
async function cbColsReady() {
  if (CB_COLS === true) return "yes";
  if (CB_COLS === false) return "missing";
  try {
    await sbFetch("/rest/v1/lynxr_campaign_formats?select=script_mode,staff_needs&limit=1");
    CB_COLS = true; return "yes";
  } catch (ex) {
    if (cbColsMissing(ex)) { CB_COLS = false; return "missing"; }
    return "error";
  }
}
const cbColsSentence = (r) => r === "missing"
  ? "“Keep it exactly” isn't installed yet — run supabase/campaign_mode_needs.sql in the Supabase SQL editor and reload, or untick it."
  : "Couldn't check whether “keep it exactly” is installed — check the connection and try again.";

/** Campaigns for one client, with a done/working/failed count per campaign.
    Populates CB_LISTS; call renderBriefsKeepScroll() after to paint it. */
async function cbListCampaigns(clientId) {
  const rows = await sbFetch(`/rest/v1/lynxr_campaigns?client_id=eq.${encodeURIComponent(clientId)}`
    + `&select=id,name,created_at${CM_MODE ? ",created_uid" : ""}&order=created_at.desc`);
  let counts = new Map();
  if (rows.length) {
    const ids = rows.map((r) => r.id).join(",");
    const formats = await sbFetch(`/rest/v1/lynxr_campaign_formats?campaign_id=in.(${ids})&select=campaign_id,status`);
    for (const f of formats) {
      const c = counts.get(f.campaign_id) || { total: 0, ready: 0, working: 0, failed: 0 };
      c.total++;
      if (f.status === "done") c.ready++;
      else if (f.status === "error") c.failed++;
      else c.working++;
      counts.set(f.campaign_id, c);
    }
  }
  const withCounts = rows.map((r) => ({ ...r, counts: counts.get(r.id) || { total: 0, ready: 0, working: 0, failed: 0 } }));
  CB_LISTS.set(clientId, { rows: withCounts, at: Date.now() });
  return withCounts;
}

/** Every client's campaign-brief count in one cheap query, for the Clients
    list card (cbClientBriefCount) — the list used to count only the legacy
    `client.briefs`, so a client with campaign briefs and no legacy ones read
    "0 briefs" there while its own page showed the real number. Never throws:
    on failure it keeps whatever map it already had and flags the error, so a
    caller can always .then() it without a catch. */
async function cbLoadCampaignCounts() {
  try {
    const rows = await sbFetch("/rest/v1/lynxr_campaigns?select=client_id");
    const map = new Map();
    for (const r of rows) map.set(r.client_id, (map.get(r.client_id) || 0) + 1);
    CB_COUNTS = { map, error: false, at: Date.now() };
  } catch (ex) {
    CB_COUNTS = { map: CB_COUNTS.map, error: true, at: Date.now() };
  }
  return CB_COUNTS;
}

/** Create a campaign and its formats in two writes. Returns the new campaign id. */
async function cbCreateCampaign({ clientId, name, instructions, brandContext, items }) {
  const [campaign] = await sbFetch("/rest/v1/lynxr_campaigns", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      client_id: clientId, name: name || "", instructions: instructions || "",
      brand_context: brandContext || {}, created_by: SB_EMAIL || "",
    }),
  });
  if (items.length) {
    try {
      await sbFetch("/rest/v1/lynxr_campaign_formats", {
        method: "POST",
        body: JSON.stringify(items.map((it, i) => ({ campaign_id: campaign.id, position: i, source_url: it.url,
          ...(CB_COLS === true ? { script_mode: it.mode } : {}) }))),
      });
    } catch (e) {
      // The campaign row already landed — don't leave a formats-less orphan
      // behind if this second write fails. Best-effort: if the delete also
      // fails, the composer still surfaces the original error either way.
      await sbFetch(`/rest/v1/lynxr_campaigns?id=eq.${campaign.id}`, { method: "DELETE" }).catch(() => {});
      throw e;
    }
  }
  return campaign.id;
}

/** Full load of one campaign + its formats, into CB_CACHE. */
async function cbLoadCampaign(id) {
  const [campaign, formats] = await Promise.all([
    sbFetch(`/rest/v1/lynxr_campaigns?id=eq.${id}&select=id,client_id,name,instructions,internal_notes,brand_context,created_at${CM_MODE ? ",created_uid" : ""}`)
      .then((rows) => rows[0]),
    cbSelFull((sel) => `/rest/v1/lynxr_campaign_formats?campaign_id=eq.${id}&select=${sel}&order=position.asc`),
  ]);
  cbHealScratch(formats);                          // a format written from scratch is always "done"
  const rec = { campaign, formats, at: Date.now() };
  CB_CACHE.set(id, rec);
  cbOutboxOverlay(id);                             // what this browser has not saved yet, back over the fresh rows (AUTOSAVE)
  return rec;
}

/** Cheap poll: light rows for every format, then a full re-fetch only for the
    ones whose updated_at moved. Returns whether anything changed. */
async function cbPoll(id) {
  const cached = CB_CACHE.get(id);
  if (!cached) { await cbLoadCampaign(id); return true; }
  const light = await sbFetch(`/rest/v1/lynxr_campaign_formats?campaign_id=eq.${id}&select=${CB_LIGHT}`);
  const byId = new Map(cached.formats.map((f) => [f.id, f]));
  const staleIds = light.filter((l) => (byId.get(l.id)?.updated_at) !== l.updated_at).map((l) => l.id);
  const deletedIds = new Set(light.map((l) => l.id));
  let changed = staleIds.length || cached.formats.some((f) => !deletedIds.has(f.id));
  if (staleIds.length) {
    const fresh = await cbSelFull((sel) => `/rest/v1/lynxr_campaign_formats?id=in.(${staleIds.join(",")})&select=${sel}`);
    for (const f of fresh) byId.set(f.id, f);
  }
  for (const id2 of byId.keys()) if (!deletedIds.has(id2)) byId.delete(id2);
  cached.formats = light.map((l) => byId.get(l.id)).filter(Boolean)
    .sort((a, b) => (a.position || 0) - (b.position || 0));
  cbHealScratch(cached.formats);
  cbOutboxOverlay(id);                             // a poll never paints the saved version over unsaved typing (AUTOSAVE)
  cached.at = Date.now();
  return changed;
}

/** CM mode: a PATCH or DELETE that row-level security filtered out comes back 200 with no rows, which every caller
    would report as done. Ask for the rows back and turn "none" into a refusal (cbError reads the leading 403 as
    "denied"). Staff: byte-for-byte the request it always was. */
function cbGuardedWrite(path, init) {
  if (!CM_MODE) return sbFetch(path, init);
  return sbFetch(`${path}${path.includes("?") ? "&" : "?"}select=id`,
    { ...init, headers: { ...(init.headers || {}), Prefer: "return=representation" } })
    .then((rows) => {
      if (!Array.isArray(rows) || !rows.length) throw new Error("403 nothing changed: this account can't change this brief any more");
      return rows;
    });
}
const cbPatchCampaign = (id, fields) => cbGuardedWrite(`/rest/v1/lynxr_campaigns?id=eq.${id}`,
  { method: "PATCH", body: JSON.stringify(fields) });
const cbPatchFormat = (id, fields) => cbGuardedWrite(`/rest/v1/lynxr_campaign_formats?id=eq.${id}`,
  { method: "PATCH", body: JSON.stringify(fields) });
const cbDeleteFormat = (id) => cbGuardedWrite(`/rest/v1/lynxr_campaign_formats?id=eq.${id}`, { method: "DELETE" });
const cbDeleteCampaign = (id) => cbGuardedWrite(`/rest/v1/lynxr_campaigns?id=eq.${id}`, { method: "DELETE" });
/** Whether this account may delete a campaign brief: staff always; a CM only one they made (created_uid, set by the
    database; the delete policy enforces the same). */
const cbCanDelete = (row) => !CM_MODE || (!!row && !!SB_UID && row.created_uid === SB_UID);
const cbAddFormats = (campaignId, items, startPos) => sbFetch("/rest/v1/lynxr_campaign_formats", {
  method: "POST",
  body: JSON.stringify(items.map((it, i) => ({ campaign_id: campaignId, position: startPos + i, source_url: it.url,
    ...(CB_COLS === true ? { script_mode: it.mode } : {}) }))),
});

/** The agency lane's last-known state (pipeline/process_campaigns.py writes
    this key). Returns the value object, or null if unwritten/unreadable. */
async function cbLaneState() {
  try {
    const rows = await sbFetch("/rest/v1/lynxr_ops?key=eq.agency.lane&select=value,updated_at");
    return rows[0]?.value || null;
  } catch { return null; }
}

// ---------- Agency roster: who may be sent a brief (plan:
// ~/.claude/plans/agency-send-brief-to-creators.md) ----------
// The roster lives entirely in its own tables (supabase/agency_roster.sql) —
// nothing below writes to lynxr_creators. rost* is the data layer; the
// Creators tab (renderRoster()) is the interface, step 5.

// Client-side mirror of the shape check write_guards.sql uses on the
// waitlist, so a typo is caught before the round trip rather than after.
const ROST_EMAIL_RE = /^[^@\s]{1,64}@[A-Za-z0-9.-]{1,255}\.[A-Za-z]{2,24}$/;

let ROSTER = null;      // array of roster rows, or null = not loaded yet
let ROSTER_ERR = "";    // "" | "missing" | "migrate" | "denied" | "other" (see cbError, rostLoad)
// email -> { has_account, confirmed } for rows not yet accepted, from the staff-only
// roster_accounts() (supabase/roster_invite_by_email.sql). null = unknown: the
// function isn't installed or the call failed, and the rows then just don't say.
let ROSTER_ACCTS = null;
let ROST_BRAND_EDIT = null;   // email whose brand editor is open on the Creators tab (rostBrandRowHtml), or null
// CM mode only: true once cm_creators() answered (supabase/cm_creators.sql is run), false while it is not installed (the
// Creators screen is then read-only and the send panel says to ask Lynx Media Group), null = not asked yet.
let CM_CAN_INVITE = null;

async function rostList() {
  // A CM may not read lynxr_roster. cm_creators() (supabase/cm_creators.sql) returns the INVITED and ACCEPTED creators of
  // the CM's companies, each with the client_ids its label names; the send panel still offers only accepted ones
  // (rostAccepted). Before that file is run it 404s, and cm_roster() (supabase/cm_portal.sql: accepted only) stands in,
  // with inviting off (CM_CAN_INVITE false).
  if (CM_MANAGER) return sbFetch("/rest/v1/rpc/mgr_roster", { method: "POST", body: "{}" });   // the whole roster, read-only (supabase/cm_manager.sql)
  if (CM_MODE) {
    try {
      const rows = await sbFetch("/rest/v1/rpc/cm_creators", { method: "POST", body: "{}" });
      CM_CAN_INVITE = true;
      return rows;
    } catch (ex) {
      if (cbError(ex) !== "missing") throw ex;
      CM_CAN_INVITE = false;
      return sbFetch("/rest/v1/rpc/cm_roster", { method: "POST", body: "{}" });
    }
  }
  return sbFetch("/rest/v1/lynxr_roster?select=email,display_name,campaign,status,creator_id,invited_at,accepted_at,left_at&order=invited_at.desc");
}

async function rostAccounts() {
  if (CM_MODE) return null;   // staff-only function; a CM's panel never shows account states
  try {
    const rows = await sbFetch("/rest/v1/rpc/roster_accounts", { method: "POST", body: "{}" });
    return new Map((rows || []).map((a) => [a.email, a]));
  } catch { return null; }
}

/* MANAGER ROSTER WRITES (plan ~/.claude/plans/lynxr-cm-manager.md). A manager has no policy on lynxr_roster: these
   functions (supabase/cm_manager.sql) are the only door, and none of them can mark anyone accepted or delete an accepted
   creator's row. A refusal comes back as { ok: false, reason } and is thrown as a plain sentence (no leading status
   code), which the Creators tab's handlers show as it is; a network or HTTP error still starts with its status code
   and gets rostErrorSentence. */
const MGR_ROSTER_SAYS = {
  not_manager: "This account can't change the roster any more.",
  bad_email: "That doesn't look like an email address.",
  too_long: "Too long — 80 characters at most.",
  busy: "Someone else just changed this creator. Try again.",
  gone: "That creator is no longer on the roster.",
  accepted: "Only Lynx Media Group staff can take an accepted creator off the roster. To take them off a client, edit their brands.",
  other: "Couldn't do that — check the connection and try again.",
};
async function mgrRosterCall(fn, body) {
  const r = await sbFetch(`/rest/v1/rpc/${fn}`, { method: "POST", body: JSON.stringify(body) });
  if (!r || r.ok !== true) throw new Error(MGR_ROSTER_SAYS[r?.reason] || MGR_ROSTER_SAYS.other);
  return r;
}

async function rostInvite(email, name, note, campaign) {
  const clean = String(email || "").trim().toLowerCase();
  if (!clean || clean.length > 254 || !ROST_EMAIL_RE.test(clean)) {
    throw new Error("That doesn't look like an email address.");
  }
  const prev = (ROSTER || []).find((r) => r.email === clean);
  const body = { email: clean };
  // A re-invite only overwrites what was typed this time; blank boxes keep what's there.
  if (!prev || name) body.display_name = name || "";
  if (!prev || note) body.note = note || "";
  // Brands are stored tidied (rostBrandLabel): "Cloey ,  write-it" -> "Cloey, write-it". A list that would pass 80
  // characters is refused with a message rather than cut mid-brand.
  const brands = rostBrandLabel(campaign);
  if (CM_MANAGER) {   // blank boxes keep what is there; someone who left is asked again (the database decides both)
    return mgrRosterCall("mgr_invite_creator", { p_email: clean, p_name: name || "", p_brands: brands, p_note: note || "" });
  }
  if (!prev || brands) body.campaign = brands;
  // Someone who left gets a fresh invite, and the popup again, when invited again.
  if (prev?.status === "left") { body.status = "invited"; body.left_at = null; }
  return sbFetch("/rest/v1/lynxr_roster", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(body),
  });
}

async function rostRemove(email) {
  if (CM_MANAGER) return mgrRosterCall("mgr_remove_creator", { p_email: email });   // pending or left rows only
  return sbFetch(`/rest/v1/lynxr_roster?email=eq.${encodeURIComponent(email)}`, { method: "DELETE" });
}

/** The Creators tab's brand Edit: save one creator's brand label in place. Unlike a re-invite, this can clear it.
    RLS: "staff update roster" (agency_roster.sql). select=email + return=representation turns a write that matched
    no row into an error instead of a false "saved". */
async function rostSetBrands(email, input) {
  const campaign = rostBrandLabel(input);
  if (CM_MANAGER) { await mgrRosterCall("mgr_set_brands", { p_email: email, p_brands: campaign }); return; }
  const rows = await sbFetch(`/rest/v1/lynxr_roster?email=eq.${encodeURIComponent(email)}&select=email`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ campaign }),
  });
  if (!Array.isArray(rows) || !rows.length) throw new Error("That creator is no longer on the roster.");
}

/** TAG THEM IN BOTH (owner, 2026-11-01: "if one creator is assigned to more than one campaign, tag them in both").
    After a send, every recipient whose brands don't already name this brief's client gets that client appended, so
    they show in its folder and its send-panel group. Staff and managers only: a CM can only send to creators who
    already carry its company. Best effort, one creator at a time: a failed tag (too long, gone) never fails the send.
    Returns the display names that were tagged. */
async function rostTagSent(creatorIds, brand) {
  const key = rostBrandKey(brand);
  if ((CM_MODE && !CM_MANAGER) || !key || !Array.isArray(ROSTER)) return [];
  const clients = rostClientBrands(), target = clients.get(key)?.key || key;
  const tagged = [];
  for (const id of creatorIds) {
    const r = ROSTER.find((x) => x.creator_id === id);
    if (!r || rostBrandParts(r.campaign).some((b) => (clients.get(b.key)?.key || b.key) === target)) continue;
    try {
      const label = rostBrandLabel([r.campaign, rostBrandTidy(brand)].filter(Boolean).join(", "));
      await rostSetBrands(r.email, label);
      r.campaign = label;
      tagged.push(r.display_name || r.email);
    } catch { /* leave this one as it was */ }
  }
  return tagged;
}

/** The send picker only ever offers accepted members — an invited-or-left
    address can't receive a delivery (the RLS policy in agency_roster.sql
    refuses it too; this just keeps the UI from offering what the database
    would reject). */
// CM mode: only the creators of the company on screen (cm_roster() tags each with the CM's matching client_ids). A
// manager, like staff, is offered every accepted creator (plan lynxr-cm-manager.md, D5).
const rostAccepted = () => (ROSTER || []).filter((r) => r.status === "accepted"
  && (!CM_MODE || CM_MANAGER || (Array.isArray(r.client_ids) && r.client_ids.includes(CLIENT_VIEW?.id))));

/** Fills ROSTER / ROSTER_ERR and repaints the Creators tab if it's on screen.
    Reuses cbError's classifier: a 404/PGRST205 (table missing, i.e.
    supabase/agency_roster.sql not applied yet) becomes ROSTER_ERR="missing". */
function rostErrorSentence(ex, verb) {
  const kind = cbError(ex);
  if (kind === "missing") return "The roster isn't installed yet — run supabase/agency_roster.sql in the Supabase SQL editor.";
  if (kind === "denied") return `This account can't ${verb} the roster.`;
  return `Couldn't ${verb} — check the connection and try again.`;
}

async function rostLoad() {
  const before = rostSendSig();
  try {
    const [rows, accts] = await Promise.all([rostList(), rostAccounts()]);
    ROSTER = rows;
    ROSTER_ACCTS = accts;
    ROSTER_ERR = "";
  } catch (ex) {
    ROSTER = null;
    ROSTER_ACCTS = null;
    // 42703 "column lynxr_roster.campaign does not exist" = this plan's SQL isn't applied
    // yet. Checked BEFORE cbError, whose /does not exist/ would call it "missing" and
    // send staff to the wrong file.
    ROSTER_ERR = !CM_MODE && /campaign/.test(String(ex?.message || "")) ? "migrate" : cbError(ex);
  }
  if (document.getElementById("roster-host")) renderRoster();
  if (document.getElementById("cl-crew")) repaintClientCrew();   // the open client's page lists its creators too
  if (rostSendSig() !== before) cbSendRosterChanged();
}

/** What an open send panel draws from the roster: who is offered, under what name, with which brands. rostLoad
    compares it before and after, so revisiting the Creators tab (which reloads the roster every time) repaints
    nothing unless something a send panel shows has changed. */
function rostSendSig() {
  if (ROSTER === null) return `none:${ROSTER_ERR}`;
  return JSON.stringify(rostAccepted().map((r) => [r.creator_id, r.email, r.display_name, r.campaign]));
}

/** The roster changed under an open send panel: a brand edited on the Creators tab, a creator removed, or the roster
    arriving after the panel opened on "Loading the roster…" (nothing redrew it before). Redraw the brief view so its
    names, chips and brand buttons match. Same guard as the campaign poll: with an editor open or a field focused, mark
    it pending (CB_PENDING) instead of wiping what is being typed. Ticks survive in CB_SEND_PICKS. */
function cbSendRosterChanged() {
  if (!document.querySelector("#briefs-host .cb-send-panel")) return;
  if (!CAMPAIGN_VIEW && !BRIEF_VIEW) return;
  if (cbEditorBusy()) { CB_PENDING = true; return; }
  renderBriefsKeepScroll();
}

// ---------- Creators tab: the roster page ----------
// Renders into #roster-host (agencyonly/index.html). Reuses the agency
// vocabulary — .section, .sec-head, .page-head, .bcard, .chip, .lbl,
// .ce-field, .bp-actions, .pill — rather than inventing classes. CSS lives in
// the AGENCY ROSTER + SENDING block at the very end of app.css.

function renderRoster() {
  const host = document.getElementById("roster-host");
  if (!host) return;
  // A CM's own Creators tab: the invite only (cmCrewRepaint); their creators are listed on each client's page
  // (clientCrewHtml). Staff and managers get the invite, Add a CM and the creators on no client below; a manager's reads
  // and writes go through the mgr_* functions (rostList, rostInvite, rostRemove, rostSetBrands), never the table.
  if (CM_MODE && !CM_MANAGER) { cmCrewRepaint(); return; }
  // A half-typed invite or CM email survives a roster re-read (a manager's send panel re-reads it): only the cards are
  // redrawn. Both forms clear their own fields before they ask for a re-read, so a finished invite still redraws all.
  const typed = ["rost-email", "rost-name", "rost-campaign", "rost-note", "cms-email"]
    .some((id) => (document.getElementById(id)?.value || "").trim());
  if (typed && ROSTER && document.getElementById("rost-list")) { repaintRosterList(); return; }
  host.innerHTML = rosterHtml();
  // "Add a CM" sits directly under the invite form (owner, 2026-10-30: "dont have him have to scroll to the bottom of the
  // entire screen"): rosterHtml leaves #cms-host there. With no form (the roster failed to load) the CMs get their own
  // island after the note.
  if (!document.getElementById("cms-host")) {
    host.insertAdjacentHTML("beforeend", `<div class="section rost-section"><div id="cms-host"></div></div>`);
  }
  document.getElementById("cms-host").innerHTML = cmsHtml();
  bindRoster(host);
  bindCms();
}

function rosterHtml() {
  if (ROSTER === null && !ROSTER_ERR) {
    return `<div class="section rost-section"><div class="sec-head"><h2>Creators</h2></div>
      <div class="loader" role="status" aria-live="polite">${loaderMark()}
        <div class="loader-text"><div class="lbl">Loading the roster…</div></div></div></div>`;
  }
  if (ROSTER_ERR === "missing") {
    return `<div class="section rost-section"><div class="sec-head"><h2>Creators</h2></div>
      <p class="note">The roster isn't installed yet — run <code>supabase/agency_roster.sql</code> in the Supabase SQL editor.</p></div>`;
  }
  if (ROSTER_ERR === "migrate") {
    return `<div class="section rost-section"><div class="sec-head"><h2>Creators</h2></div>
      <p class="note">The roster needs one more update — run <code>supabase/roster_invite_by_email.sql</code> in the Supabase SQL editor.</p></div>`;
  }
  if (ROSTER_ERR === "denied") {
    return `<div class="section rost-section"><div class="sec-head"><h2>Creators</h2></div>
      <p class="note">This account can't read the roster.</p></div>`;
  }
  if (ROSTER_ERR) {
    return `<div class="section rost-section"><div class="sec-head"><h2>Creators</h2></div>
      <p class="note">Couldn't load the roster. <button type="button" class="ghost" id="rost-retry">Try again</button></p></div>`;
  }
  const accepted = ROSTER.filter((r) => r.status === "accepted").length;
  return `<div class="section rost-section">
    <div class="sec-head"><h2>Creators <span class="pill">${accepted}</span></h2></div>
    <p class="lbl rost-where">Each client's creators are on its page in Clients.</p>
    <form class="client-details rost-invite" id="rost-invite-form" novalidate>
      <div class="ce-grid">
        <label class="ce-field"><span class="lbl">Email</span>
          <input type="email" id="rost-email" autocomplete="off" placeholder="them@example.com"></label>
        <label class="ce-field"><span class="lbl">Name (optional)</span>
          <input type="text" id="rost-name" autocomplete="off"></label>
        <label class="ce-field"><span class="lbl">Brand (optional)</span>
          <input type="text" id="rost-campaign" autocomplete="off" maxlength="80"
            list="rost-campaign-opts" placeholder="e.g. Cloey — shown in their invite">
          <datalist id="rost-campaign-opts">${rostCampaignOptions()}</datalist></label>
        <label class="ce-field ce-wide"><span class="lbl">Note (optional)</span>
          <input type="text" id="rost-note" autocomplete="off" placeholder="agency only — never reaches the creator"></label>
      </div>
      <div class="bp-actions">
        <button type="submit" class="btn" id="rost-invite-go">Invite</button>
      </div>
      <p class="bp-msg cb-msg" id="rost-invite-msg" role="status" aria-live="polite"></p>
    </form>
    <div id="cms-host"></div>
    <p class="bp-msg cb-msg" id="rost-list-msg" role="status" aria-live="polite"></p>
    <div class="rost-list" id="rost-list">${rosterListHtml()}</div>
  </div>`;
}

/** Suggestions for the Campaign box: the agency's own client names, read straight from the
    Clients cache. Not through loadClients(), which can write while it reads. A datalist
    suggests without restricting, the same as the brand form's niche box. */
function rostCampaignOptions() {
  const list = clientsCacheList();
  const names = [...new Set(list.map((c) => String(c?.company || "").trim()).filter(Boolean))].sort();
  return names.map((n) => `<option value="${escapeHtml(n)}"></option>`).join("");
}

/* BRANDS (owner, 2026-10-05: pick creators "by the brand they are working for"). The brand is the roster's `campaign`
   label, typed on the invite: one brand, or several with commas ("Cloey, OncourseAI"). Brands are compared by a loose
   key, so "OncourseAI", "oncourse ai" and "Oncourse-AI" are one brand, and a label naming one of the agency's clients
   (its company, or the brand on its details) is shown in the client's own spelling. Nothing looser than that: two
   brands that only look alike stay apart, because a brief sent to the wrong creators is worse than one more click. */
const ROST_NO_BRAND = "_none";   // never a real key: keys are letters and digits only
const rostBrandTidy = (s) => String(s ?? "").trim().replace(/\s+/g, " ");
const rostBrandKey = (s) => rostBrandTidy(s).replace(/\s+campaign$/i, "")
  .normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
// creator.js lynxKey is this same function: the creator link (agCreatorLink) depends on both agreeing. Change both together.

/** One label -> [{ key, raw, name }], in order, one per brand. `raw` is the tidied text as typed (what is stored);
    `name` drops a trailing " campaign" (what is shown). Empty and punctuation-only parts are dropped. */
function rostBrandParts(label) {
  const out = [], seen = new Set();
  for (const part of String(label ?? "").split(/[,;]/)) {
    const raw = rostBrandTidy(part), key = rostBrandKey(raw);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, raw, name: raw.replace(/\s+campaign$/i, "") });
  }
  return out;
}

/** What gets stored for a typed brand box: the parts, tidied, joined with ", ". Refuses rather than cutting a brand in
    half when that passes the column's 80 characters (roster_invite_by_email.sql). */
function rostBrandLabel(input) {
  const label = rostBrandParts(input).map((b) => b.raw).join(", ");
  if (label.length > 80) throw new Error("Too long — 80 characters at most.");
  return label;
}

/** loose key -> { key, name } in the agency's own spelling, for every client: its company name, and as a second
    spelling the brand on its details (ctx.brand). Read straight from the Clients cache, the same way
    rostCampaignOptions does (not loadClients(), which can write while it reads). A company name always beats
    another client's brand name. */
function rostClientBrands() {
  const list = clientsCacheList();
  const map = new Map();
  for (const c of list) {
    const name = rostBrandTidy(c?.company), key = rostBrandKey(name);
    if (key && !map.has(key)) map.set(key, { key, name });
  }
  for (const c of list) {
    const target = map.get(rostBrandKey(c?.company)), alias = rostBrandKey(c?.ctx?.brand);
    if (target && alias && !map.has(alias)) map.set(alias, target);
  }
  return map;
}

/** The send panel's brand groups for these roster rows.
    groups: [{ key, name, ids }] — this brief's brand(s) first, then by name, "no brand" (ROST_NO_BRAND) last.
    byId: creator_id -> [{ key, name }] for the chips. briefKeys: the keys that are this brief's own brand, from
    `briefNames` (the client's company, the brief's brand name). */
function rostBrandGroups(rows, briefNames = []) {
  const clients = rostClientBrands();
  const groups = new Map(), byId = new Map();
  for (const r of rows) {
    const brands = [];
    for (const b of rostBrandParts(r.campaign)) {
      const c = clients.get(b.key) || b;
      if (!brands.some((x) => x.key === c.key)) brands.push({ key: c.key, name: c.name });
    }
    byId.set(r.creator_id, brands);
    for (const b of brands.length ? brands : [{ key: ROST_NO_BRAND, name: "" }]) {
      if (!groups.has(b.key)) groups.set(b.key, { key: b.key, name: b.name, ids: [] });
      groups.get(b.key).ids.push(r.creator_id);
    }
  }
  const briefKeys = new Set(briefNames.map(rostBrandKey).filter(Boolean).map((k) => clients.get(k)?.key || k));
  const rank = (g) => (g.key === ROST_NO_BRAND ? 2 : briefKeys.has(g.key) ? 0 : 1);
  const list = [...groups.values()]
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  return { groups: list, byId, briefKeys };
}

/** One plain sentence per row: what the creator's side looks like right now. */
function rostStateLine(r) {
  if (r.status === "accepted") return "Accepted — you can send them briefs.";
  if (r.status === "left") return "Left the roster. Invite this email again to send them a new invite.";
  if (!ROSTER_ACCTS) return "Invited — waiting for them to accept.";
  const a = ROSTER_ACCTS.get(r.email);
  if (!a || !a.has_account) return "No lynxr account with this email yet — they'll see the invite when they sign up with it.";
  if (!a.confirmed) return "Signed up, but hasn't confirmed their email yet — the invite shows once they do.";
  return "Has a lynxr account — they'll see the invite the next time they open lynxr.";
}

/** The Creators tab's list: only the creators whose brands name no client (rostUnplaced). Everyone else is listed on
    their client's page (clientCrewHtml). Nothing at all when every creator is on a client. */
function rosterListHtml() {
  if (!ROSTER.length) {
    return `<div class="empty">${emptyMark("idle")}<p><strong>No creators yet.</strong></p>
      <p>Invite one by email — they'll see the invite as a popup the next time they open lynxr with that email.</p></div>`;
  }
  const rows = rostUnplaced();
  if (!rows.length) return "";
  return `<h3 class="rost-unplaced-h">Not on a client yet <span class="pill">${rows.length}</span></h3>
    <p class="lbl rost-unplaced-rule">Their brand doesn't name a client. Edit it to put them on one.</p>
    ${rostCardsHtml(rows)}`;
}

/** One card per roster row: name, email, status and date, brands with Edit, the state line, and the trash (none on an
    accepted creator for a manager). The Creators tab's "Not on a client yet" list and every client's page draw these. */
function rostCardsHtml(rows) {
  return `<div class="rost-cards">` + rows.map((r) => {
    const chipCls = r.status === "accepted" ? " good" : r.status === "left" ? " bad" : "";
    const dateIso = r.status === "accepted" ? r.accepted_at : r.status === "left" ? r.left_at : r.invited_at;
    const date = escapeHtml(String(dateIso || "").slice(0, 10));
    return `<article class="bcard rost-card" data-email="${escapeHtml(r.email)}">
      <div class="bcard-main minw0">
        <div class="bcard-title">${escapeHtml(r.display_name || r.email)}</div>
        <div class="lbl">${escapeHtml(r.email)} · <span class="chip${chipCls}">${escapeHtml(r.status)}</span> · ${date}</div>
        ${rostBrandRowHtml(r)}
        <p class="rost-state">${escapeHtml(rostStateLine(r))}</p>
      </div>
      ${CM_MANAGER && r.status === "accepted" ? "" : `<button type="button" class="ghost danger icon-only rost-remove"
        aria-label="Remove ${escapeHtml(r.email)} from the roster" title="Remove from roster">${TRASH_SVG}</button>`}
    </article>`;
  }).join("") + `</div>`;
}

/** A creator's brands on the Creators tab: chips plus an Edit button, or the one-line editor while ROST_BRAND_EDIT
    names this row. The chips show the label as stored; the send panel shows the client's own spelling instead. */
function rostBrandRowHtml(r) {
  if (ROST_BRAND_EDIT === r.email) {
    return `<form class="rost-brand-form" novalidate>
        <label class="ce-field"><span class="lbl">Brands</span>
          <input type="text" class="rost-brand-input" autocomplete="off" maxlength="80" list="rost-campaign-opts"
            value="${escapeHtml(r.campaign || "")}" placeholder="e.g. Cloey, OncourseAI"></label>
        <div class="bp-actions">
          <button type="submit" class="btn rost-brand-save">Save</button>
          <button type="button" class="ghost rost-brand-cancel">Cancel</button>
        </div>
      </form>
      <p class="lbl rost-brand-hint">Commas between several brands. Until they accept, they see this in their invite.</p>
      <p class="bp-msg cb-msg" id="rost-brand-msg" role="status" aria-live="polite"></p>`;
  }
  const brands = rostBrandParts(r.campaign);
  const who = escapeHtml(r.display_name || r.email);
  return `<div class="rost-brands">
      ${brands.length ? brands.map((b) => `<span class="chip cb-brand-chip">${escapeHtml(b.name)}</span>`).join("") : `<span class="lbl">No brand</span>`}
      <button type="button" class="ghost rost-brand-edit" aria-label="${brands.length ? "Edit brands" : "Add a brand"} for ${who}">${brands.length ? "Edit" : "Add brand"}</button>
    </div>`;
}

function bindRoster(host) {
  document.getElementById("rost-retry")?.addEventListener("click", () => rostLoad());

  const form = document.getElementById("rost-invite-form");
  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = document.getElementById("rost-invite-msg");
    const emailInput = document.getElementById("rost-email");
    const nameInput = document.getElementById("rost-name");
    const noteInput = document.getElementById("rost-note");
    const campaignInput = document.getElementById("rost-campaign");
    const go = document.getElementById("rost-invite-go");
    const typed = String(emailInput.value || "").trim().toLowerCase();
    const was = (ROSTER || []).find((r) => r.email === typed)?.status;
    go.disabled = true;
    try {
      await rostInvite(emailInput.value, nameInput.value.trim(), noteInput.value.trim(), campaignInput.value.trim());
      emailInput.value = ""; nameInput.value = ""; noteInput.value = ""; campaignInput.value = "";
      await rostLoad();
      // Their card is on the client page their brand names, not on this tab (plan agency-creators-in-client-folders.md).
      const row = (ROSTER || []).find((r) => r.email === typed);
      const names = row ? rostClientNamesFor(row) : [];
      cbMsg(document.getElementById("rost-invite-msg"), (was === "accepted"
        ? "Updated. They're already on the roster."
        : "Invited. They'll see it as a popup the next time they open lynxr with that email.")
        + (names.length ? ` Find them under ${cmAnd(names)} in Clients.` : ""), "good", true);
    } catch (ex) {
      cbMsg(msg, ex?.message && !/^\d/.test(ex.message) ? ex.message : rostErrorSentence(ex, "invite to"), "bad", true);
    } finally {
      const g = document.getElementById("rost-invite-go");
      if (g) g.disabled = false;
    }
  });

  bindRosterList(host, rostTabCtx());
}

/** Which list a set of roster cards is in. scope: the box the cards sit in ("#roster-host" = the Creators tab,
    "#cl-crew" = a client's page); msgId: where a refusal or a move is said; repaint: redraws just these cards (never the
    invite form above them); clientId: the client whose page it is, or null. */
const rostTabCtx = () => ({ scope: "#roster-host", msgId: "rost-list-msg", repaint: repaintRosterList, clientId: null });

/** The cards' own controls: Remove (the two-click armDelete) and the brand editor. Separate from bindRoster so a list
    can redraw just its cards. */
function bindRosterList(root, ctx = rostTabCtx()) {
  root.querySelectorAll(".rost-remove").forEach((btn) => {
    const card = btn.closest(".rost-card");
    const email = card?.dataset.email;
    armDelete(btn, "Remove", async () => {
      try {
        await rostRemove(email);
        await rostLoad();
      } catch (ex) {
        cbMsg(document.getElementById(ctx.msgId),
          ex?.message && !/^\d/.test(ex.message) ? ex.message : rostErrorSentence(ex, "remove from"), "bad", true);
      }
    });
  });

  const focusEdit = (email) => [...document.querySelectorAll(`${ctx.scope} .rost-card`)]
    .find((c) => c.dataset.email === email)?.querySelector(".rost-brand-edit")?.focus();
  const close = (email) => { ROST_BRAND_EDIT = null; ctx.repaint(); focusEdit(email); };
  root.querySelectorAll(".rost-brand-edit").forEach((btn) => btn.addEventListener("click", () => {
    ROST_BRAND_EDIT = btn.closest(".rost-card")?.dataset.email || null;
    ctx.repaint();
    const inp = document.querySelector(`${ctx.scope} .rost-brand-input`);
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  }));
  root.querySelectorAll(".rost-brand-cancel").forEach((btn) => btn.addEventListener("click", () =>
    close(btn.closest(".rost-card")?.dataset.email)));
  root.querySelectorAll(".rost-brand-input").forEach((inp) => inp.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    close(inp.closest(".rost-card")?.dataset.email);
  }));
  root.querySelectorAll(".rost-brand-form").forEach((form) => form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const card = form.closest(".rost-card");
    const email = card?.dataset.email;
    const who = card?.querySelector(".bcard-title")?.textContent?.trim() || email;
    const save = form.querySelector(".rost-brand-save");
    if (save) save.disabled = true;
    try {
      await rostSetBrands(email, form.querySelector(".rost-brand-input")?.value || "");
      ROST_BRAND_EDIT = null;
      await rostLoad();   // redraws the Creators tab, the open client's page and any open send panel (cbSendRosterChanged)
      const moved = rostMovedSentence(email, who, ctx.clientId);
      if (moved) cbMsg(document.getElementById(ctx.msgId), moved, "good");
      else focusEdit(email);
    } catch (ex) {
      if (save) save.disabled = false;
      cbMsg(document.getElementById("rost-brand-msg"), ex?.message && !/^\d/.test(ex.message) ? ex.message : rostErrorSentence(ex, "update"), "bad", true);
    }
  }));
}

/** Redraw only the cards: opening or closing a brand editor must not wipe what is typed in the invite form above. */
function repaintRosterList() {
  const list = document.getElementById("rost-list");
  if (!list || !ROSTER) return;
  list.innerHTML = rosterListHtml();
  bindRosterList(list, rostTabCtx());
}

/* CREATORS ON THEIR CLIENT'S PAGE (owner, 2026-10-31: "for the list of creators, put that under the client side. If I
   were to click on Chloe, I see all the Chloe creators within that folder, and just have it be the CM and creator
   adds"; plan ~/.claude/plans/agency-creators-in-client-folders.md). A creator is on a client when one of their brands
   names it: its company, or the brand on its details, by the loose key. That is the send panel's rule
   (rostClientBrands, rostBrandGroups), so a client's page and its "<client> creators" send button always agree. A CM's
   rows carry client_ids from cm_creators(), the database's own match and the one cm_remove_creator() acts on, so a CM's
   pages use those. A creator with two brands is on both pages. The Creators tab keeps the invite, Add a CM and the
   creators whose brands name no client (rostUnplaced). */

/** The roster rows on this client's page. */
function rostRowsForClient(client) {
  if (!ROSTER || !client) return [];
  if (CM_MODE && !CM_MANAGER) return ROSTER.filter((r) => Array.isArray(r.client_ids) && r.client_ids.includes(client.id));
  const clients = rostClientBrands(), key = rostBrandKey(client.company);
  if (!key) return [];
  return ROSTER.filter((r) => rostBrandParts(r.campaign).some((b) => clients.get(b.key)?.key === key));
}

/** The clients a roster row's brands name, in the agency's own spelling (staff and managers; a CM never needs it). */
function rostClientNamesFor(r, clients = rostClientBrands()) {
  const out = [];
  for (const b of rostBrandParts(r?.campaign)) {
    const c = clients.get(b.key);
    if (c && !out.includes(c.name)) out.push(c.name);
  }
  return out;
}

/** The Creators tab's list: the rows whose brands name no client, brandless ones included. */
function rostUnplaced() {
  const clients = rostClientBrands();
  return (ROSTER || []).filter((r) => !rostClientNamesFor(r, clients).length);
}

/** After a brand edit: one sentence when the creator left the list they were edited in, "" while they are still in it.
    On a client's page (clientId) they leave when their brands stop naming it; on the Creators tab, when they name one.
    Shown through cbMsg (textContent), so `who` needs no escaping. */
function rostMovedSentence(email, who, clientId) {
  const r = (ROSTER || []).find((x) => x.email === email);
  if (!r) return "";
  const names = rostClientNamesFor(r);
  if (!clientId) return names.length ? `Saved. ${who} moved to ${cmAnd(names)} in Clients.` : "";
  const client = loadClients().find((c) => c.id === clientId);
  if (!client || rostRowsForClient(client).includes(r)) return "";
  return names.length ? `Saved. ${who} moved to ${cmAnd(names)}.`
    : `Saved. ${who} isn't on a client any more. Find them on the Creators tab.`;
}

/* A client's creators, under its briefs, on the staff page (renderClientPage) and the CM / manager page
   (renderCmClientPage). They are drawn the way the Briefs list above them is (app.css: CREATORS ON THEIR CLIENT'S PAGE).
   Staff and managers get the Creators tab's own cards (rostCardsHtml: brands and Edit, the state line, the trash; a
   manager gets no trash on an accepted creator). A CM gets theirs (cmCrewCardsHtml: one way off, for this client). The
   roster is read once per client page opened (clientCrewOpened), and every rostLoad redraws this box
   (repaintClientCrew), so an invite, an edit or a removal made anywhere shows here. Inviting stays on the Creators tab;
   an empty page links there. */
function clientCrewHtml(client) {
  return `<div class="section rost-section cl-crew" id="cl-crew" data-client="${escapeHtml(client.id)}">
    <div class="sec-head"><h2 id="cl-crew-h">${clientCrewHeadHtml(client)}</h2></div>
    <p class="bp-msg cb-msg" id="cl-crew-msg" role="status" aria-live="polite"></p>
    <div id="cl-crew-list">${clientCrewListHtml(client)}</div>
  </div>`;
}

function clientCrewHeadHtml(client) {
  return ROSTER && !ROSTER_ERR ? `Creators <span class="pill">${rostRowsForClient(client).length}</span>` : "Creators";
}

function clientCrewListHtml(client) {
  if (ROSTER === null && !ROSTER_ERR) {
    return `<div class="loader" role="status" aria-live="polite">${loaderMark()}
      <div class="loader-text"><div class="lbl">Loading creators…</div></div></div>`;
  }
  if (ROSTER_ERR === "denied") return `<p class="note">This account can't read the roster.</p>`;
  if (ROSTER_ERR) return `<p class="note">Couldn't load the creators. <button type="button" class="ghost" id="cl-crew-retry">Try again</button></p>`;
  const rows = rostRowsForClient(client);
  const cm = CM_MODE && !CM_MANAGER;
  if (rows.length) return cm ? cmCrewCardsHtml(rows, client.id) : rostCardsHtml(rows);
  const co = escapeHtml(client.company);
  const how = cm && !CM_CAN_INVITE ? "Lynx Media Group invites them for now. They show up here once they accept."
    : cm ? "Invite them on the Creators tab. They show up here as soon as you do."
    : `Invite them on the Creators tab with ${co} as their brand.`;
  return `<div class="empty">${emptyMark("idle")}<p><strong>No creators on ${co} yet.</strong></p><p>${how}</p>
    ${cm && !CM_CAN_INVITE ? "" : `<button type="button" class="ghost" id="cl-crew-goto">Invite a creator</button>`}</div>`;
}

/** Wire a client page's creators box: its cards, Try again, and the empty page's "Invite a creator". */
function bindClientCrew(client) {
  const list = document.getElementById("cl-crew-list");
  if (!list) return;
  document.getElementById("cl-crew-retry")?.addEventListener("click", () => rostLoad());
  document.getElementById("cl-crew-goto")?.addEventListener("click", () => rostGotoInvite(client));
  if (CM_MODE && !CM_MANAGER) bindCmCrewList(list, "cl-crew-msg");
  else bindRosterList(list, { scope: "#cl-crew", msgId: "cl-crew-msg", repaint: repaintClientCrew, clientId: client.id });
}

/** Both client pages call this once drawn: wire the box, and re-read the roster once per client opened. Not on every
    repaint of the same page: the live sync and the CM refresh repaint it often. */
function clientCrewOpened(client) {
  bindClientCrew(client);
  if (CL_CREW_READ === client.id && (ROSTER !== null || ROSTER_ERR)) return;
  CL_CREW_READ = client.id;
  rostLoad();
}

/** Redraw the open client page's creators (heading count and cards) and leave its message line alone. rostLoad calls
    this. NEVER call rostLoad from here: they would call each other forever. */
function repaintClientCrew() {
  const box = document.getElementById("cl-crew");
  const client = box && loadClients().find((c) => c.id === box.dataset.client);
  if (!client) return;
  document.getElementById("cl-crew-h").innerHTML = clientCrewHeadHtml(client);
  document.getElementById("cl-crew-list").innerHTML = clientCrewListHtml(client);
  bindClientCrew(client);
}

/** An empty client page's "Invite a creator": the Creators tab with the invite ready for this client. A CM gets their
    own form opened on this company (cmGotoCreators). Staff and managers get the brand box filled with the client's
    name (only when it is empty, so a half-typed invite is never overwritten) and the cursor in the email box. */
function rostGotoInvite(client) {
  if (CM_MODE && !CM_MANAGER) { cmGotoCreators(client.id); return; }
  activateTab("tab-roster");
  const brand = document.getElementById("rost-campaign");
  if (brand && !brand.value.trim()) brand.value = client.company;
  document.getElementById("rost-email")?.focus();
}

// ---------- CMs: who builds briefs for which companies (plan ~/.claude/plans/lynxr-cm-portal.md) ----------
// Staff only (supabase/cm_portal.sql): lynxr_cms is written only through staff_add_cm() (checks is_staff()) and
// deleted by staff; lynxr_cm_clients is written and deleted by staff. A CM MANAGER may do all of it too
// (supabase/cm_manager.sql). Shown on the Creators tab, directly under the invite form (plan lynxr-cm-manager.md, D9).
/* ---------- THE WAITLIST, FOR STAFF (owner, 2026-11-20; plan ~/.claude/plans/waitlist-referral-queue.md, step 12) ----------
   A card at the top of the Creators tab: how many are waiting, "Release the next 100" (two clicks, armDelete: no
   confirm()), "Let one person in", and "Send them" for let-in emails that have not gone yet. STAFF ONLY: activateTab
   calls this only when !CM_MODE, so a CM or a CM manager never gets the card (the function refuses them anyway: it
   checks lynxr_staff). Built in JS because agencyonly/index.html is not cache-stamped.
   The numbers come from staff_waitlist_stats() (supabase/waitlist_queue.sql; null for anyone not staff). The actions go
   to the waitlist Edge Function (supabase/functions/waitlist; its header holds the call contract), which writes the
   invites and sends the emails. UPDATES ARE SURGICAL: the card is built once, then each re-read only rewrites the
   tile numbers, the button's count and the "Send them" row, so a half-typed email and a result line survive it. */
const WL_STAFF_SAYS = {
  missing: "The waitlist isn't installed yet — run supabase/waitlist_queue.sql in the Supabase SQL editor.",
  denied: "This account can't read the waitlist.",
  loadFail: "Couldn't load the waitlist.",
  unreachable: "Couldn't reach the waitlist. Try again.",
  notStaff: "This account can't release the waitlist.",
  off: "The waitlist is switched off (the WAITLIST_MODE secret on the function).",
  tooSoon: "A batch just went out. Wait a minute.",
  badN: "Couldn't release: the batch size isn't valid.",
  badEmail: "That doesn't look like an email address.",
  capWhy: "the daily email cap, or a send that failed",
  hint: "Campaign creators don't need the waitlist: invite them on the roster below.",
  capHint: "Up to 80 emails go out a day unless the cap was raised; the rest wait under Send them.",
};
let WL_STATS = null;          // the last staff_waitlist_stats() answer
let WL_RELEASE_N = 0;         // the batch size the release button was built with (armDelete keeps its face)

/** The function, as staff: the session's bearer token, a JSON body, NO apikey header (the 2026-09-21 preflight bug,
    creator.js "apikey"), and sbFetch's refresh-once on a 401. Resolves {status, body}; a network failure throws. */
async function wlStaffCall(body) {
  const attempt = () => fetch(`${SB_URL}/functions/v1/waitlist`, {
    method: "POST",
    headers: { "content-type": "application/json", Authorization: `Bearer ${SB_TOKEN}` },
    body: JSON.stringify(body),
  });
  let res = await attempt();
  if (res.status === 401 && sbLoadSession()?.refresh_token) {
    try {
      SB_REFRESHING = SB_REFRESHING
        || sbRefresh(sbLoadSession().refresh_token).finally(() => { SB_REFRESHING = null; });
      await SB_REFRESHING;
      res = await attempt();
    } catch { /* refresh failed: the 401 stands */ }
  }
  const out = await res.json().catch(() => ({}));
  return { status: res.status, body: out && typeof out === "object" ? out : {} };
}

function wlHost() {
  let host = document.getElementById("wl-host");
  if (!host) {
    const roster = document.getElementById("roster-host");
    if (!roster) return null;
    roster.insertAdjacentHTML("beforebegin", '<div id="wl-host"></div>');
    host = document.getElementById("wl-host");
  }
  return host;
}

async function wlCardLoad() {
  const host = wlHost();
  if (!host) return;
  if (!host.querySelector(".wl-card")) {
    host.innerHTML = `<div class="section wl-card-wait"><div class="loader" role="status" aria-live="polite">${loaderMark()}
      <div class="loader-text"><div class="lbl">Loading the waitlist…</div></div></div></div>`;
  }
  let stats;
  try {
    stats = await sbFetch("/rest/v1/rpc/staff_waitlist_stats", { method: "POST", body: "{}" });
  } catch (ex) {
    const m = String(ex?.message || "");
    if (host.querySelector(".wl-card")) return;              // a re-read that failed: keep the card as it was
    if (/^404\b|PGRST202|could not find the function/i.test(m)) { wlCardNote(host, WL_STAFF_SAYS.missing, false); return; }
    wlCardNote(host, WL_STAFF_SAYS.loadFail, true);
    return;
  }
  if (!stats || typeof stats !== "object") { wlCardNote(host, WL_STAFF_SAYS.denied, false); return; }
  WL_STATS = stats;
  if (!host.querySelector(".wl-card")) wlCardBuild(host);
  wlCardPaint(host);
}

function wlCardNote(host, text, retry) {
  host.innerHTML = `<div class="section wl-card-note"><div class="sec-head"><h2>Waitlist</h2></div>
    <p class="note">${escapeHtml(text)}${retry ? ' <button type="button" class="ghost" id="wl-retry">Try again</button>' : ""}</p></div>`;
  document.getElementById("wl-retry")?.addEventListener("click", () => { host.innerHTML = ""; wlCardLoad(); });
}

function wlCardBuild(host) {
  host.innerHTML = `<div class="section wl-card">
    <div class="sec-head"><h2>Waitlist</h2></div>
    <div class="stats wl-stats" id="wl-stats">
      <div class="stat"><div class="label">Waiting</div><div class="value" data-k="waiting"></div><div class="sub">in line</div></div>
      <div class="stat"><div class="label">From friends</div><div class="value" data-k="referred"></div><div class="sub">joined with a friend's link</div></div>
      <div class="stat"><div class="label">Let in</div><div class="value" data-k="released"></div><div class="sub" id="wl-last"></div></div>
      <div class="stat"><div class="label">Made an account</div><div class="value" data-k="joined"></div><div class="sub wl-gift-sub" id="wl-joined-sub">from a waitlist invite</div></div>
    </div>
    <div class="wl-release-row"><span id="wl-release-slot"></span></div>
    <p class="lbl wl-cap">${escapeHtml(WL_STAFF_SAYS.capHint)}</p>
    <form class="wl-letin" id="wl-letin-form" novalidate>
      <label class="ce-field wl-letin-field"><span class="lbl">Let one person in</span>
        <input type="email" id="wl-letin-email" autocomplete="off" placeholder="them@example.com"></label>
      <button type="submit" class="ghost" id="wl-letin-go">Let in</button>
    </form>
    <p class="wl-unmailed" id="wl-unmailed" hidden><span id="wl-unmailed-n"></span>
      <button type="button" class="ghost" id="wl-send-them">Send them</button></p>
    <p class="bp-msg cb-msg" id="wl-msg" role="status" aria-live="polite"></p>
    <p class="lbl wl-hint">${escapeHtml(WL_STAFF_SAYS.hint)}</p>
  </div>`;
  WL_RELEASE_N = 0;
  document.getElementById("wl-letin-form").addEventListener("submit", (e) => { e.preventDefault(); wlLetIn(); });
  document.getElementById("wl-send-them").addEventListener("click", wlSendThem);
  host.querySelectorAll("#wl-stats .value").forEach((el) => { el.dataset.fresh = "1"; });
}

/** Rewrite only what a new stats answer changes. */
function wlCardPaint(host) {
  const s = WL_STATS || {};
  host.querySelectorAll("#wl-stats .value").forEach((el) => {
    const n = Number(s[el.dataset.k]) || 0;
    if (el.dataset.fresh) { delete el.dataset.fresh; animateCount(el, n, (v) => fmt(Math.round(v))); }
    else el.textContent = fmt(n);
  });
  /* C57 (plan waitlist-beli-referrals B15): how many of them came in on a friend's invite, once any have. */
  const jsub = document.getElementById("wl-joined-sub");
  if (jsub) jsub.textContent = "from a waitlist invite" + (Number(s.gift_joined) > 0 ? ` · ${fmt(Number(s.gift_joined))} from friends' invites` : "");
  const last = document.getElementById("wl-last");
  if (last) last.textContent = s.last_batch ? `last batch #${s.last_batch}${s.last_batch_at ? ", " + agoLabel(s.last_batch_at) : ""}` : "no batch yet";
  const n = Math.max(1, Number(s.batch_size) || 100);
  if (n !== WL_RELEASE_N) {                       // armDelete remembers the face, so a new count is a new button
    WL_RELEASE_N = n;
    const slot = document.getElementById("wl-release-slot");
    if (slot) {
      slot.innerHTML = `<button type="button" class="btn wl-release" id="wl-release">Release the next ${fmt(n)}</button>`;
      const btn = document.getElementById("wl-release");
      armDelete(btn, "Release", () => wlRelease(btn, n));
    }
  }
  const un = Number(s.unmailed) || 0;
  const row = document.getElementById("wl-unmailed");
  if (row) {
    row.hidden = un <= 0;
    document.getElementById("wl-unmailed-n").textContent = `${fmt(un)} let-in ${un === 1 ? "email" : "emails"} not sent yet`;
  }
}

function wlSay(text, tone) { cbMsg(document.getElementById("wl-msg"), text, tone, true); }
/** A refusal every action shares, or null when the answer is the action's own. */
function wlStaffRefusal(r) {
  if (r.status === 401 || r.status === 403) return WL_STAFF_SAYS.notStaff;
  if (r.body.status === "off") return WL_STAFF_SAYS.off;
  if (r.status >= 500 || r.body.status === "error" || r.body.error === "error") return WL_STAFF_SAYS.unreachable;
  return null;
}

async function wlRelease(btn, n) {
  btn.disabled = true;
  btn.classList.remove("armed");
  btn.textContent = "Releasing…";
  try {
    const r = await wlStaffCall({ action: "release", n });
    const no = wlStaffRefusal(r);
    const b = r.body;
    if (no) wlSay(no, "bad");
    else if (b.error === "too_soon") wlSay(WL_STAFF_SAYS.tooSoon, "bad");
    else if (b.error === "bad_n") wlSay(WL_STAFF_SAYS.badN, "bad");
    else if (Number.isFinite(Number(b.batch))) {
      const un = Number(b.unmailed) || 0;
      wlSay(`Batch ${b.batch}: ${fmt(Number(b.released) || 0)} let in, ${fmt(Number(b.mailed) || 0)} emailed.`
        + (un > 0 ? ` ${fmt(un)} not emailed yet (${WL_STAFF_SAYS.capWhy}) — press Send them later.` : ""),
        un > 0 ? "" : "good");
    } else wlSay(WL_STAFF_SAYS.unreachable, "bad");
  } catch { wlSay(WL_STAFF_SAYS.unreachable, "bad"); }
  btn.disabled = false;
  btn.textContent = `Release the next ${fmt(n)}`;
  wlCardLoad();
}

async function wlLetIn() {
  const input = document.getElementById("wl-letin-email");
  const go = document.getElementById("wl-letin-go");
  const email = String(input?.value || "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(email)) { wlSay(WL_STAFF_SAYS.badEmail, "bad"); input?.focus(); return; }
  go.disabled = true;
  try {
    const r = await wlStaffCall({ action: "let_in", email });
    const no = wlStaffRefusal(r);
    const st = r.body.status;
    if (no) wlSay(no, "bad");
    else if (st === "sent") { wlSay(`Sent to ${email}.`, "good"); input.value = ""; }
    else if (st === "has_account") wlSay(`${email} already has an account.`, "");
    else if (st === "bad_email") wlSay(WL_STAFF_SAYS.badEmail, "bad");
    else if (st === "mail_failed" && r.body.in_unmailed === false)
      wlSay(`Let in, but the email to ${email} didn't send. They weren't on the waitlist, so Send them won't list them: press Let in again.`, "bad");
    else if (st === "mail_failed") wlSay(`Let in, but the email to ${email} didn't send — press Send them.`, "bad");
    else wlSay(WL_STAFF_SAYS.unreachable, "bad");
  } catch { wlSay(WL_STAFF_SAYS.unreachable, "bad"); }
  go.disabled = false;
  wlCardLoad();
}

async function wlSendThem() {
  const btn = document.getElementById("wl-send-them");
  btn.disabled = true;
  try {
    const r = await wlStaffCall({ action: "retry_release" });
    const no = wlStaffRefusal(r);
    const b = r.body;
    if (no) wlSay(no, "bad");
    else if (Number.isFinite(Number(b.listed))) {
      const listed = Number(b.listed) || 0, mailed = Number(b.mailed) || 0, un = Number(b.unmailed) || 0;
      if (!listed) wlSay("Nothing was waiting to send.", "");
      else wlSay(`Sent ${fmt(mailed)} of ${fmt(listed)}.`
        + (un > 0 ? ` ${fmt(un)} still waiting (${WL_STAFF_SAYS.capWhy}) — press Send them again later.` : ""),
        un > 0 ? "" : "good");
    } else wlSay(WL_STAFF_SAYS.unreachable, "bad");
  } catch { wlSay(WL_STAFF_SAYS.unreachable, "bad"); }
  btn.disabled = false;
  wlCardLoad();
}

let CMS = null;               // [{ user_id, email, added_at, lynxr_cm_clients: [{ client_id }] }] | null = not loaded
let CMS_ERR = "";             // "" | "missing" | "denied" | "other" (cbError)
const CMS_BUSY = new Set();   // `${uid}|${clientId}` toggles in flight
let CMS_OPEN = false;         // the "CMs N" fold: closed by default, opened by an add, kept across repaints
const CMS_SAYS = {
  added: "Added. They'll see “CM view” in their lynxr account menu. Now tick the companies they work on.",
  no_account: "No lynxr account uses that email yet. Let them in from Waitlist above (they get an email to create their account), then add them again.",
  unconfirmed: "They signed up but haven't confirmed their email yet. Once they click the link in their inbox, add them again.",
  already: "They're already a CM.",
  bad_email: "That doesn't look like an email address.",
  not_staff: "This account can't add CMs.",
  missing: "CMs aren't installed yet — run supabase/cm_portal.sql in the Supabase SQL editor.",
  other: "Couldn't add them — check the connection and try again.",
  assignFail: "Couldn't put them on that company — check the connection and try again.",
  unassignFail: "Couldn't take them off that company — check the connection and try again.",
  removed: "Removed. They can't open the CM view any more.",
  removeFail: "Couldn't remove them — check the connection and try again.",
};

async function cmsLoad() {
  try {
    const rows = await sbFetch("/rest/v1/lynxr_cms?select=user_id,email,added_at,lynxr_cm_clients(client_id)&order=added_at.desc");
    CMS = Array.isArray(rows) ? rows : [];
    CMS_ERR = "";
  } catch (ex) {
    CMS = null;
    CMS_ERR = cbError(ex);
  }
  repaintCms();
}
const cmsAdd = (email) => sbFetch("/rest/v1/rpc/staff_add_cm",
  { method: "POST", body: JSON.stringify({ p_email: String(email || "").trim().toLowerCase() }) });
async function cmsRemove(uid) {
  const rows = await sbFetch(`/rest/v1/lynxr_cms?user_id=eq.${encodeURIComponent(uid)}&select=user_id`,
    { method: "DELETE", headers: { Prefer: "return=representation" } });
  if (!Array.isArray(rows) || !rows.length) throw new Error("403 not removed");
}
function cmsAssign(uid, clientId, on) {
  if (on) {
    return sbFetch("/rest/v1/lynxr_cm_clients", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" },
      body: JSON.stringify({ cm_id: uid, client_id: clientId }) });
  }
  return sbFetch(`/rest/v1/lynxr_cm_clients?cm_id=eq.${encodeURIComponent(uid)}&client_id=eq.${encodeURIComponent(clientId)}`,
    { method: "DELETE" });
}

function cmsHtml() {
  const head = `<h3 class="cms-h">CMs</h3>`;
  if (CMS === null && !CMS_ERR) {
    return `<div class="cm-section cms-block">${head}<div class="loader" role="status" aria-live="polite">${loaderMark()}
      <div class="loader-text"><div class="lbl">Loading CMs…</div></div></div></div>`;
  }
  if (CMS_ERR === "missing") return `<div class="cm-section cms-block">${head}<p class="note">CMs aren't installed yet — run <code>supabase/cm_portal.sql</code> in the Supabase SQL editor.</p></div>`;
  if (CMS_ERR === "denied") return `<div class="cm-section cms-block">${head}<p class="note">This account can't manage CMs.</p></div>`;
  if (CMS_ERR) return `<div class="cm-section cms-block">${head}<p class="note">Couldn't load the CMs. <button type="button" class="ghost" id="cms-retry">Try again</button></p></div>`;
  const clients = loadClients().filter((c) => c && c.id)
    .sort((a, b) => String(a.company || "").localeCompare(String(b.company || ""), undefined, { sensitivity: "base" }));
  return `<div class="cm-section cms-block">
    <form class="cms-add" id="cms-add-form" novalidate>
      <label class="ce-field cms-add-field"><span class="lbl">Add a CM</span>
        <input type="email" id="cms-email" autocomplete="off" placeholder="them@example.com"></label>
      <button type="submit" class="ghost" id="cms-add-go">Add CM</button>
    </form>
    <p class="lbl cms-rule">They need a lynxr account with this email first. If they don't have one, let them in from Waitlist above.</p>
    <p class="bp-msg cb-msg" id="cms-msg" role="status" aria-live="polite"></p>
    <details class="cb-more cms-more" id="cms-more"${CMS_OPEN ? " open" : ""}>
      <summary>CMs <span class="pill">${CMS.length}</span></summary>
      <p class="lede">A CM signs in with their own lynxr account and builds briefs only for the companies you tick here.
        They never see the database, other clients, suggested videos or ops.</p>
      <div class="cms-list" id="cms-list">${cmsListHtml(clients)}</div>
    </details>
  </div>`;
}

function cmsListHtml(clients) {
  if (!CMS.length) {
    return `<div class="empty">${emptyMark("idle")}<p><strong>No CMs yet.</strong></p>
      <p>Add one by email, then tick the companies they work on.</p></div>`;
  }
  return `<div class="rost-cards">` + CMS.map((m) => {
    const on = new Set((m.lynxr_cm_clients || []).map((a) => a.client_id));
    const n = clients.filter((c) => on.has(c.id)).length;
    const who = escapeHtml(m.email || "this CM");
    return `<article class="bcard cm-card" data-uid="${escapeHtml(m.user_id)}">
      <div class="bcard-main minw0">
        <div class="bcard-title">${escapeHtml(m.email || "—")}</div>
        <div class="lbl">added ${escapeHtml(String(m.added_at || "").slice(0, 10))} · <span class="cm-count">${cbPlural(n, "company", "companies")}</span></div>
        <div class="cm-cos" role="group" aria-label="Companies ${who} works on">
          ${clients.length ? clients.map((c) => `<button type="button" class="ghost cm-co-toggle" data-client="${escapeHtml(c.id)}"
            aria-pressed="${on.has(c.id)}">${escapeHtml(c.company || "Client")}</button>`).join("")
            : `<span class="lbl">No clients yet. Add one on the Clients tab.</span>`}
        </div>
      </div>
      <button type="button" class="ghost danger icon-only cm-remove" aria-label="Remove ${who} as a CM" title="Remove as a CM">${TRASH_SVG}</button>
    </article>`;
  }).join("") + `</div>`;
}

/** Redraw only the CMs section (a roster repaint redraws it too, through renderRoster). */
function repaintCms() {
  const host = document.getElementById("cms-host");
  if (!host) return;
  host.innerHTML = cmsHtml();
  bindCms();
}

function bindCms() {
  const host = document.getElementById("cms-host");
  if (!host) return;
  document.getElementById("cms-retry")?.addEventListener("click", () => cmsLoad());
  document.getElementById("cms-more")?.addEventListener("toggle", (e) => { CMS_OPEN = e.target.open; });
  document.getElementById("cms-add-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = document.getElementById("cms-email");
    const msg = () => document.getElementById("cms-msg");
    const email = String(input?.value || "").trim().toLowerCase();
    if (!ROST_EMAIL_RE.test(email)) {
      cbMsg(msg(), CMS_SAYS.bad_email, "bad", true);
      markInvalid(input, "cms-msg");
      input?.focus();
      return;
    }
    clearInvalid(input);
    const go = document.getElementById("cms-add-go");
    if (go) go.disabled = true;
    try {
      const r = await cmsAdd(email);
      if (r && r.ok) {
        CMS_OPEN = true;                           // open the list on them, so their companies can be ticked at once
        await cmsLoad();                           // redraws the section: the form comes back empty
        cbMsg(document.getElementById("cms-msg"), CMS_SAYS.added, "good", true);
        const card = [...document.querySelectorAll("#cms-list .cm-card")].find((c) => c.dataset.uid === String(r.user_id || ""));
        card?.scrollIntoView({ block: "nearest" });
        card?.querySelector(".cm-co-toggle")?.focus({ preventScroll: true });
        return;
      }
      cbMsg(msg(), CMS_SAYS[r?.reason] || CMS_SAYS.other, "bad", true);
    } catch (ex) {
      cbMsg(msg(), cbError(ex) === "missing" ? CMS_SAYS.missing : CMS_SAYS.other, "bad", true);
    } finally {
      const g = document.getElementById("cms-add-go");
      if (g) g.disabled = false;
    }
  });
  host.querySelectorAll(".cm-co-toggle").forEach((btn) => btn.addEventListener("click", async () => {
    const card = btn.closest(".cm-card");
    const uid = card?.dataset.uid, clientId = btn.dataset.client;
    const key = `${uid}|${clientId}`;
    if (!uid || !clientId || CMS_BUSY.has(key)) return;
    const on = btn.getAttribute("aria-pressed") !== "true";
    CMS_BUSY.add(key);
    btn.setAttribute("aria-pressed", String(on));     // drawn at once; put back if the write fails
    try {
      await cmsAssign(uid, clientId, on);
      const m = (CMS || []).find((x) => x.user_id === uid);
      if (m) {
        const rest = (m.lynxr_cm_clients || []).filter((a) => a.client_id !== clientId);
        m.lynxr_cm_clients = on ? [...rest, { client_id: clientId }] : rest;
      }
      const count = card.querySelector(".cm-count");
      if (count) count.textContent = cbPlural(card.querySelectorAll('.cm-co-toggle[aria-pressed="true"]').length, "company", "companies");
    } catch {
      btn.setAttribute("aria-pressed", String(!on));
      cbMsg(document.getElementById("cms-msg"), on ? CMS_SAYS.assignFail : CMS_SAYS.unassignFail, "bad", true);
    } finally {
      CMS_BUSY.delete(key);
    }
  }));
  host.querySelectorAll(".cm-remove").forEach((btn) => {
    const uid = btn.closest(".cm-card")?.dataset.uid;
    armDelete(btn, "Remove", async () => {
      try {
        await cmsRemove(uid);
        await cmsLoad();
        cbMsg(document.getElementById("cms-msg"), CMS_SAYS.removed, "good");
      } catch {
        cbMsg(document.getElementById("cms-msg"), CMS_SAYS.removeFail, "bad", true);
      }
    });
  });
}

// ---------- Showcase: "made with lynxr" entries (plan ~/.claude/plans/lynxr-showcase.md) ----------
// Staff approve which creators' videos the landing page may show. The tables and every rule live in supabase/showcase.sql;
// this tab reads them (staff policies) and writes only through the staff_showcase_* functions. Rendering is further down.
let SC = null;        // { candidates, entries, log, pub } once loaded
let SC_ERR = "";      // "" | "missing" (SQL not applied) | "denied" | "other"

async function scLoad() {
  try {
    const [candidates, entries, log, pub] = await Promise.all([
      sbFetch("/rest/v1/rpc/staff_showcase_candidates", { method: "POST", body: "{}" }),
      sbFetch("/rest/v1/lynxr_showcase_entries?select=id,pub_id,kind,platform,handle,url,posted_at,status,check_status,check_fails,cover_path,connection,sponsor,sponsor_note,consent_note,consent_on,made_with,made_with_note,rank,note,added_at,decided_at&order=decided_at.desc.nullslast&limit=200"),
      sbFetch("/rest/v1/lynxr_showcase_log?select=at,entry_id,actor_role,action,detail&order=at.desc&limit=100"),
      sbFetch("/rest/v1/rpc/showcase_public", { method: "POST", body: "{}" }),
    ]);
    SC = { candidates: Array.isArray(candidates) ? candidates : [], entries: Array.isArray(entries) ? entries : [],
      log: Array.isArray(log) ? log : [], pub: pub && typeof pub === "object" ? pub : {} };
    SC_ERR = "";
  } catch (ex) {
    SC = null;
    SC_ERR = cbError(ex);
  }
  if (document.getElementById("showcase-host")) renderShowcase();
}

const SC_WHY = {
  connection_hidden: "This creator is on the roster or has a free plan — pick that connection.",
  has_account_no_consent: "This creator has a lynxr account. They need to turn on 'Feature my videos' in their Settings.",
  duplicate: "That video is already live.",
  bad_url: "Paste the video's own TikTok or Instagram link.",
  bad_handle: "Type the account's username (needed for Instagram).",
  bad_choice: "Pick a connection and say whether it is a paid video.",
  consent: "Write who agreed, how, and the date (10+ characters).",
  made_with: "Say how we know lynxr wrote it (10+ characters).",
  brand_note: "Say which brand agreed and how.",
  format: "That format no longer exists.",
  handle_mismatch: "The handle doesn't match the link.",
  not_candidate: "This video can't be approved any more (consent or the script link changed).",
  no_consent: "The creator has turned the showcase off.",
};
const scWhy = (why) => SC_WHY[why] || "Couldn't save — check the connection and try again.";

/** One staff write: POST the function, reload the tab on success. -> { ok } or { ok: false, why }. */
async function scRpc(fn, args) {
  try {
    const r = await sbFetch(`/rest/v1/rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });
    if (r && r.ok) { await scLoad(); return { ok: true }; }
    return { ok: false, why: (r && r.why) || "other" };
  } catch { return { ok: false, why: "other" }; }
}
const scDecide = (postId, decision, f = {}) => scRpc("staff_showcase_decide", {
  p_post_id: postId, p_decision: decision, p_connection: f.connection || null, p_sponsor: f.sponsor || null,
  p_sponsor_note: f.sponsorNote || null, p_note: f.note || null });
const scAddAgency = (f) => scRpc("staff_showcase_add_agency", {
  p_url: f.url, p_handle: f.handle || null, p_consent_note: f.consentNote, p_consent_on: f.consentOn || null,
  p_made_with_note: f.madeWith, p_format_id: f.formatId || null, p_sponsor: f.sponsor, p_sponsor_note: f.sponsorNote || null,
  p_connection: f.connection, p_note: f.note || null });
const scSet = (id, action, rank, note) => scRpc("staff_showcase_set", { p_id: id, p_action: action, p_rank: rank ?? null, p_note: note ?? null });

/** An entry that counts toward the 3 the landing page needs: approved, checked, with its cover stored. */
const scReady = (e) => e.status === "approved" && e.check_status === "ok" && !!e.cover_path;

// ---------- The Showcase tab: render (plan ~/.claude/plans/lynxr-showcase.md) ----------
// Renders into #showcase-host (agencyonly/index.html). Reuses the agency vocabulary (.section, .sec-head, .bcard, .chip, .pill,
// .lbl, .ce-field, .bp-actions, .ghost, .btn, .note); the few layout rules live in the SHOWCASE block at the end of app.css.
// The sections are separate boxes so a reload never rebuilds the "add a video" form while someone is typing in it.
const SC_PLAT = { tiktok: "TikTok", instagram: "Instagram" };
const SC_CHECK = { pending: "fetching cover…", ok: "ready", not_found: "video gone", mismatch: "handle doesn't match", failed: "couldn't read" };
const SC_STATUS_ORDER = ["approved", "rejected", "removed", "withdrawn"];
const scDay = (iso) => (iso ? String(iso).slice(0, 10) : "");
const scLink = (url, handle) => { const u = safeUrl(url); return u ? `<a href="${escapeHtml(u)}" target="_blank" rel="noopener noreferrer">@${escapeHtml(handle)}</a>` : `@${escapeHtml(handle)}`; };

function renderShowcase() {
  const host = document.getElementById("showcase-host");
  if (!host) return;
  if (!host.querySelector("#sc-status")) {
    host.innerHTML = `<div class="section sc-section" id="sc-status"></div><div class="section sc-section" id="sc-cand"></div>`
      + `<div class="section sc-section" id="sc-entries"></div><div class="section sc-section" id="sc-addwrap"></div>`
      + `<div class="section sc-section" id="sc-log"></div>`;
    buildShowcaseAdd(document.getElementById("sc-addwrap"));
    bindShowcase(host);
  }
  const box = (id) => document.getElementById(id);
  const status = box("sc-status");
  const rest = ["sc-cand", "sc-entries", "sc-addwrap", "sc-log"].map(box);
  if (!SC) {
    rest.forEach((el) => { el.hidden = true; });
    if (!SC_ERR) {
      status.innerHTML = `<div class="sec-head"><h2>Showcase</h2></div><div class="loader" role="status" aria-live="polite">${loaderMark()}`
        + `<div class="loader-text"><div class="lbl">Loading the showcase…</div></div></div>`;
    } else if (SC_ERR === "missing") {
      status.innerHTML = `<div class="sec-head"><h2>Showcase</h2></div><p class="note">Run <code>supabase/showcase.sql</code> in the Supabase SQL editor.</p>`;
    } else if (SC_ERR === "denied") {
      status.innerHTML = `<div class="sec-head"><h2>Showcase</h2></div><p class="note">This account can't read the showcase.</p>`;
    } else {
      status.innerHTML = `<div class="sec-head"><h2>Showcase</h2></div><p class="note">Couldn't load the showcase. <button type="button" class="ghost" data-sc="retry">Try again</button></p>`;
    }
    return;
  }
  rest.forEach((el) => { el.hidden = false; });
  const ready = SC.entries.filter(scReady).length;
  const live = (SC.pub.entries || []).length;
  const typ = SC.pub.typical;
  status.innerHTML = `<div class="sec-head"><h2>Showcase</h2></div>`
    + `<p class="sc-line"><strong>${live ? `Live on lynxr.io: ${live}` : `Not on lynxr.io yet — ${ready} of 3 ready`}</strong></p>`
    + `<p class="sc-line">${typ ? `Typical figure: ${compact(typ.views)} views at day 7 from ${Number(typ.n)} videos`
      : "Typical figure: not enough data yet (needs 30 videos with a week of numbers, from 5 creators)"}</p>`
    + `<p class="note">The landing page shows the showcase only when both are ready.</p>`;

  box("sc-cand").innerHTML = `<div class="sec-head"><h2>Waiting for a decision <span class="pill">${SC.candidates.length}</span></h2></div>`
    + (SC.candidates.length ? SC.candidates.map(scCandidateHtml).join("")
      : `<p class="note">No videos waiting. Creators appear here when they turn on "Feature my videos" and mark a video as made with a lynxr script.</p>`);

  const groups = SC_STATUS_ORDER.map((st) => [st, SC.entries.filter((e) => e.status === st)]).filter(([, rows]) => rows.length);
  box("sc-entries").innerHTML = `<div class="sec-head"><h2>Entries <span class="pill">${SC.entries.length}</span></h2></div>`
    + (groups.length ? groups.map(([st, rows]) => `<h3 class="lbl sc-group">${escapeHtml(st)} · ${rows.length}</h3>${rows.map(scEntryHtml).join("")}`).join("")
      : `<p class="note">Nothing here yet.</p>`);
  box("sc-entries").querySelectorAll('[data-sc="remove"]').forEach((b) => {
    armDelete(b, "Remove?", async () => {
      const r = await scSet(Number(b.dataset.id), "remove");
      if (!r.ok) scRowMsg(b.closest(".sc-entry"), scWhy(r.why));
    });
  });

  box("sc-log").innerHTML = `<div class="sec-head"><h2>History</h2></div>`
    + (SC.log.length ? `<ul class="sc-log-list">${SC.log.map((l) => {
      const d = l.detail && typeof l.detail === "object" ? l.detail : {};
      const bits = ["withdrawn", "post_id"].filter((k) => d[k] !== undefined).map((k) => `${k} ${Number(d[k])}`);
      return `<li>${escapeHtml(String(l.at || "").slice(0, 16).replace("T", " "))} · ${escapeHtml(l.actor_role)} · ${escapeHtml(l.action)}`
        + `${l.entry_id != null ? ` · #${Number(l.entry_id)}` : ""}${bits.length ? ` · ${escapeHtml(bits.join(", "))}` : ""}</li>`;
    }).join("")}</ul>` : `<p class="note">No history yet.</p>`);
}

function scCandidateHtml(c) {
  const id = Number(c.post_id);
  const hint = ["agency", "comp"].includes(c.hint) ? c.hint : "none";
  const conn = (v, label) => `<label class="cb-check"><input type="radio" name="sc-conn-${id}" value="${v}"${hint === v ? " checked" : ""}`
    + `${v === "none" && hint !== "none" ? ` disabled title="This creator is on the roster or has a free plan, so the tile has to say so."` : ""}> <span>${label}</span></label>`;
  return `<div class="bcard sc-cand" data-post="${id}">`
    + `<div class="sc-cand-top"><span class="chip">${escapeHtml(SC_PLAT[c.platform] || c.platform)}</span> ${scLink(c.url, c.handle)}`
    + ` <span>${c.views == null ? "no views yet" : `${compact(c.views)} views`}</span>`
    + ` <span>posted ${escapeHtml(scDay(c.posted_at) || "date unknown")}</span> <span>script written ${escapeHtml(scDay(c.script_at))}</span>`
    + `${c.again ? ` <span class="chip">asked before</span>` : ""}</div>`
    + `<fieldset class="sc-fs"><legend class="lbl">Connection</legend>${conn("none", "None")}${conn("agency", "Lynx Media Group roster")}${conn("comp", "Free lynxr plan")}</fieldset>`
    + `<fieldset class="sc-fs"><legend class="lbl">Sponsored</legend>`
    + `<label class="cb-check"><input type="radio" name="sc-spon-${id}" value="none" checked> <span>Not a paid video for a brand</span></label>`
    + `<label class="cb-check"><input type="radio" name="sc-spon-${id}" value="brand_ok"> <span>Paid for a brand — the brand agreed</span></label>`
    + `<input type="text" class="sc-sponsor-note" maxlength="500" placeholder="Which brand agreed, and how" aria-label="Which brand agreed, and how" hidden></fieldset>`
    + `<label class="ce-field"><span class="lbl">Note (optional)</span><input type="text" class="sc-note" maxlength="500" autocomplete="off"></label>`
    + `<div class="bp-actions"><button type="button" class="btn" data-sc="approve">Approve</button> <button type="button" class="ghost" data-sc="reject">Reject</button></div>`
    + `<p class="bp-msg" role="status" aria-live="polite"></p></div>`;
}

function scEntryHtml(e) {
  const id = Number(e.id);
  const thumb = e.cover_path ? `<img class="sc-thumb" src="${escapeHtml(coverBase() + e.cover_path)}" alt="" width="48" height="85" loading="lazy">` : `<span class="sc-thumb sc-nothumb"></span>`;
  const chips = [e.kind, e.status, SC_CHECK[e.check_status] || e.check_status,
    e.connection === "agency" ? "roster" : e.connection === "comp" ? "free plan" : "", e.sponsor === "brand_ok" ? "paid for a brand" : ""]
    .filter(Boolean).map((t) => `<span class="chip">${escapeHtml(t)}</span>`).join(" ");
  const agency = e.kind === "agency"
    ? `<p class="sc-meta">Consent: ${escapeHtml(e.consent_note || "")} (${escapeHtml(scDay(e.consent_on))})<br>Made with lynxr: ${escapeHtml(e.made_with_note || "")}</p>` : "";
  const back = e.status === "removed" || e.status === "rejected"
    ? `<button type="button" class="ghost" data-sc="restore" data-id="${id}">Restore</button>` : "";
  const rank = e.status === "approved"
    ? `<label class="sc-rank"><span class="lbl">Rank</span><input type="number" min="-100" max="100" step="1" value="${Number(e.rank) || 0}" aria-label="Rank, higher shows first"></label>`
      + ` <button type="button" class="ghost" data-sc="rank" data-id="${id}">Save</button>`
      + ` <button type="button" class="ghost" data-sc="remove" data-id="${id}">Remove</button>` : "";
  return `<div class="bcard sc-entry" data-id="${id}">${thumb}<div class="sc-entry-main">`
    + `<div class="sc-cand-top">${scLink(e.url, e.handle)} ${chips}</div>${agency}`
    + `<div class="bp-actions">${rank}${back}</div><p class="bp-msg" role="status" aria-live="polite"></p></div></div>`;
}

/** Show a sentence under a card or row. */
function scRowMsg(el, text) {
  const m = el && el.querySelector(".bp-msg");
  if (!m) return;
  m.textContent = text;
  m.className = "bp-msg show bad";
}

/** The "add an agency creator's video" form: built once, never rebuilt by a reload. */
function buildShowcaseAdd(wrap) {
  wrap.innerHTML = `<details id="sc-add"><summary class="sec-head"><h2>Add an agency creator's video</h2></summary>`
    + `<form class="client-details" id="sc-add-form" novalidate>`
    + `<div class="ce-grid">`
    + `<label class="ce-field ce-wide"><span class="lbl">Video link</span><input type="url" id="sc-url" autocomplete="off" placeholder="https://www.tiktok.com/@name/video/…"></label>`
    + `<label class="ce-field"><span class="lbl">Handle (needed for Instagram)</span><input type="text" id="sc-handle" autocomplete="off" maxlength="31"></label>`
    + `<label class="ce-field"><span class="lbl">Consent date</span><input type="date" id="sc-consent-on"></label>`
    + `<label class="ce-field ce-wide"><span class="lbl">Who agreed, and how</span><input type="text" id="sc-consent" maxlength="500" autocomplete="off" placeholder="e.g. Maya agreed by DM on 5 Oct 2026; screenshot in the drive"></label>`
    + `<label class="ce-field ce-wide"><span class="lbl">How we know lynxr wrote it</span><input type="text" id="sc-madewith" maxlength="500" autocomplete="off" placeholder="e.g. from the Glow campaign brief, format 3"></label>`
    + `<label class="ce-field ce-wide"><span class="lbl">Format it came from (optional)</span><select id="sc-format"><option value="">None</option></select></label>`
    + `</div>`
    + `<fieldset class="sc-fs"><legend class="lbl">Sponsored</legend>`
    + `<label class="cb-check"><input type="radio" name="sc-add-spon" value="none" checked> <span>Not a paid video for a brand</span></label>`
    + `<label class="cb-check"><input type="radio" name="sc-add-spon" value="brand_ok"> <span>Paid for a brand — the brand agreed</span></label>`
    + `<input type="text" id="sc-add-sponsor-note" maxlength="500" placeholder="Which brand agreed, and how" aria-label="Which brand agreed, and how" hidden></fieldset>`
    + `<fieldset class="sc-fs"><legend class="lbl">Connection</legend>`
    + `<label class="cb-check"><input type="radio" name="sc-add-conn" value="agency" checked> <span>Lynx Media Group roster</span></label>`
    + `<label class="cb-check"><input type="radio" name="sc-add-conn" value="comp"> <span>Free lynxr plan</span></label>`
    + `<label class="cb-check"><input type="radio" name="sc-add-conn" value="none"> <span>None</span></label></fieldset>`
    + `<label class="ce-field"><span class="lbl">Note (optional)</span><input type="text" id="sc-add-note" maxlength="500" autocomplete="off"></label>`
    + `<div class="bp-actions"><button type="submit" class="btn" id="sc-add-go">Add</button></div>`
    + `<p class="note" id="sc-add-msg" role="status" aria-live="polite"></p>`
    + `</form></details>`;
  const q = (id) => wrap.querySelector(`#${id}`);
  q("sc-consent-on").max = new Date().toISOString().slice(0, 10);
  // The handle is read off a TikTok link; typing one by hand stops that.
  q("sc-handle").addEventListener("input", () => { q("sc-handle").dataset.touched = "1"; });
  q("sc-url").addEventListener("input", () => {
    const m = /tiktok\.com\/@([a-z0-9._]{1,30})\/video\//i.exec(q("sc-url").value);
    if (m && !q("sc-handle").dataset.touched) q("sc-handle").value = m[1].toLowerCase();
  });
  let formatsLoaded = false;
  q("sc-add").addEventListener("toggle", async () => {
    if (!q("sc-add").open || formatsLoaded) return;
    formatsLoaded = true;
    try {
      const rows = await sbFetch("/rest/v1/lynxr_campaign_formats?select=id,position,lynxr_campaigns(name)&status=eq.done&order=created_at.desc&limit=100");
      for (const f of Array.isArray(rows) ? rows : []) {
        const o = document.createElement("option");
        o.value = f.id;
        o.textContent = `${f.lynxr_campaigns?.name || "Campaign"} · format ${Number(f.position) + 1}`;
        q("sc-format").appendChild(o);
      }
    } catch { formatsLoaded = false; }
  });
  wrap.querySelectorAll('input[name="sc-add-spon"]').forEach((r) => r.addEventListener("change", () => {
    q("sc-add-sponsor-note").hidden = wrap.querySelector('input[name="sc-add-spon"]:checked').value !== "brand_ok";
  }));
  q("sc-add-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const go = q("sc-add-go"), msg = q("sc-add-msg");
    const val = (id) => q(id).value.trim();
    go.disabled = true;
    msg.textContent = "";
    const r = await scAddAgency({
      url: val("sc-url"), handle: val("sc-handle"), consentNote: val("sc-consent"), consentOn: q("sc-consent-on").value,
      madeWith: val("sc-madewith"), formatId: q("sc-format").value, note: val("sc-add-note"),
      sponsor: wrap.querySelector('input[name="sc-add-spon"]:checked').value, sponsorNote: val("sc-add-sponsor-note"),
      connection: wrap.querySelector('input[name="sc-add-conn"]:checked').value });
    go.disabled = false;
    if (r.ok) {
      q("sc-add-form").reset();
      delete q("sc-handle").dataset.touched;
      q("sc-add-sponsor-note").hidden = true;
      msg.textContent = "Added. The cover is fetched within a few minutes.";
    } else msg.textContent = scWhy(r.why);
  });
}

/** Clicks and changes inside the Showcase tab, bound once on the host. */
function bindShowcase(host) {
  host.addEventListener("change", (ev) => {
    if (!/^sc-spon-/.test(ev.target.name || "")) return;
    const card = ev.target.closest(".sc-cand");
    card.querySelector(".sc-sponsor-note").hidden = card.querySelector('input[name^="sc-spon-"]:checked').value !== "brand_ok";
  });
  host.addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-sc]");
    if (!b || b.disabled) return;
    const kind = b.dataset.sc;
    if (kind === "retry") { SC_ERR = ""; renderShowcase(); scLoad(); return; }
    if (kind === "approve" || kind === "reject") {
      const card = b.closest(".sc-cand");
      const id = Number(card.dataset.post);
      const picked = (name) => card.querySelector(`input[name="${name}-${id}"]:checked`)?.value;
      card.querySelectorAll("button").forEach((x) => { x.disabled = true; });
      const r = await scDecide(id, kind, { connection: picked("sc-conn"), sponsor: picked("sc-spon"),
        sponsorNote: card.querySelector(".sc-sponsor-note").value.trim(), note: card.querySelector(".sc-note").value.trim() });
      if (!r.ok) { card.querySelectorAll("button").forEach((x) => { x.disabled = false; }); scRowMsg(card, scWhy(r.why)); }
      return;
    }
    const row = b.closest(".sc-entry");
    const id = Number(b.dataset.id);
    if (kind === "restore") {
      b.disabled = true;
      const r = await scSet(id, "restore");
      if (!r.ok) { b.disabled = false; scRowMsg(row, scWhy(r.why)); }
    } else if (kind === "rank") {
      b.disabled = true;
      const r = await scSet(id, "rank", Number(row.querySelector(".sc-rank input").value) || 0);
      if (!r.ok) { b.disabled = false; scRowMsg(row, scWhy(r.why)); }
    }
  });
}

// ---------- Staff feedback triage, categorization, and resolution ----------
const FB_STATE = {
  owner: null,
  loading: false,
  loaded: false,
  legacySchema: false,
  error: "",
  statusFilter: "open",
  categoryFilter: "all",
  platformFilter: "all",
  priorityFilter: "all",
  query: "",
  rows: [],
  assignees: [],
  workflowReady: false,
  drafts: new Map(),
  saving: new Set(),
  epoch: 0,
  loadToken: null,
};

SB_FEEDBACK_RESET = (nextOwner) => {
  if(nextOwner && (!FB_STATE.owner || FB_STATE.owner===nextOwner))return;
  FB_STATE.epoch++;
  Object.assign(FB_STATE,{owner:null,rows:[],query:'',assignees:[],workflowReady:false,drafts:new Map(),saving:new Set(),loaded:false,loading:false,loadToken:null});
  document.getElementById('feedback-admin-host')?.replaceChildren();
};
window.addEventListener('storage',event=>{if(event.key===null||event.key===SB_SESSION_KEY)SB_FEEDBACK_RESET(sbLoadSession()?.user?.id||null);});

function fbShared() {
  return globalThis.LynxrFeedback || {
    CATEGORIES: ["bug", "correction", "rating", "request"],
    CATEGORY_LABELS: { bug: "Bug report", correction: "User correction", rating: "Generation rating", request: "Feature request", legacy: "Legacy feedback" },
    STATUSES: ["new", "triaged", "in_progress", "resolved", "wont_fix"],
    STATUS_LABELS: { new: "New", triaged: "Triaged", in_progress: "In progress", resolved: "Resolved", wont_fix: "Won't fix" },
    PRIORITIES: ["low", "normal", "high", "urgent"],
    normalizeFeedbackRow: (r) => ({
      id: r?.id || "",
      hasCreator: Boolean(r?.creator_id),
      email: r?.email || "",
      kind: r?.kind || "idea",
      category: r?.category || (r?.kind === "broken" ? "bug" : "legacy"),
      status: r?.status || "new",
      priority: r?.priority || "normal",
      message: String(r?.message || ""),
      rating: null,
      context: null,
      structured: false,
      page: r?.page || "",
      resolutionNote: r?.resolution_note || "",
      actionRef: r?.action_ref || "",
      resolvedAt: r?.resolved_at || null,
      createdAt: r?.created_at || null,
      updatedAt: r?.updated_at || null,
    }),
    redactFeedbackForExport: () => { throw new Error("Feedback export unavailable. Reload before exporting."); },
  };
}

function fbFmtTime(iso) {
  if (!iso) return "unknown time";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toISOString().slice(0, 16).replace("T", " ") + "Z";
}

function fbSortRows(rows) {
  const stOrder = { new: 1, triaged: 2, in_progress: 3, resolved: 4, wont_fix: 5 };
  const prOrder = { urgent: 1, high: 2, normal: 3, low: 4 };
  return rows.slice().sort((a, b) => {
    const sd = (stOrder[a.status] || 9) - (stOrder[b.status] || 9);
    if (sd !== 0) return sd;
    const pd = (prOrder[a.priority] || 9) - (prOrder[b.priority] || 9);
    if (pd !== 0) return pd;
    return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
  });
}

function fbFilteredRows() {
  const q = FB_STATE.query.trim().toLowerCase();
  const isOpen = (st) => st === "new" || st === "triaged" || st === "in_progress";
  return fbSortRows(FB_STATE.rows).filter((r) => {
    if (FB_STATE.statusFilter === "open" && !isOpen(r.status)) return false;
    if (FB_STATE.statusFilter !== "all" && FB_STATE.statusFilter !== "open" && r.status !== FB_STATE.statusFilter) return false;
    if (FB_STATE.categoryFilter !== "all" && r.category !== FB_STATE.categoryFilter) return false;
    if (FB_STATE.platformFilter !== "all" && (r.context?.platform === 'ios' || r.context?.platform === 'web' ? r.context.platform : 'unknown') !== FB_STATE.platformFilter) return false;
    if (FB_STATE.priorityFilter !== "all" && r.priority !== FB_STATE.priorityFilter) return false;
    if (!q) return true;
    const ctxText = r.context ? Object.values(r.context).join(" ") : "";
    const hay = [r.id, r.category, r.status, r.priority, r.message, r.email, r.page, r.actionRef, r.resolutionNote, ctxText].join("\n").toLowerCase();
    return hay.includes(q);
  });
}

function fbOwnerCurrent(owner) { return !!owner && SB_UID === owner && !!SB_TOKEN && sbLoadSession()?.user?.id === owner; }
function fbSafeError(message) { return Object.assign(new Error(message),{feedbackSafe:true}); }

function fbDraft(row) {
  return FB_STATE.drafts.get(row.id) || {revision:row.revision,status:row.status,priority:row.priority,
    actionRef:row.actionRef,resolutionNote:row.resolutionNote,assignedTo:row.assignedTo || '',relatedTo:row.relatedTo || ''};
}

function fbRememberForm(form,row) {
  const before=fbDraft(row),value=name=>form.elements[name]?.value || '';
  const draft={revision:before.revision,status:value('status'),priority:value('priority'),actionRef:value('action_ref'),
    resolutionNote:value('resolution_note'),assignedTo:value('assigned_to'),relatedTo:value('related_to')};
  FB_STATE.drafts.set(row.id,draft);
  return draft;
}

async function fbSaveDraft(owner,id) {
  if (!fbOwnerCurrent(owner) || !FB_STATE.workflowReady || FB_STATE.saving.has(id)) return null;
  const row=FB_STATE.rows.find(r=>r.id===id),draft=row && fbDraft(row);
  if (!row || !draft) throw fbSafeError('Report is no longer in this view. Your draft is retained.');
  let body;
  try { body=globalThis.LynxrFeedback.triageUpdate(row,draft); }
  catch { throw fbSafeError('Check report revision, status, note length and UUIDs. Your draft is retained.'); }
  const epoch=FB_STATE.epoch;
  FB_STATE.saving.add(id);
  try {
    const res=await sbFetch('/rest/v1/rpc/staff_update_feedback_v2',{method:'POST',body:JSON.stringify(body)});
    if (!fbOwnerCurrent(owner) || FB_STATE.epoch!==epoch) return null;
    if (!res?.ok) throw fbSafeError(res?.why==='conflict'?'Another staff member changed this report. Your draft is retained. Refresh to compare, then discard or copy your edits.':res?.why==='bad_assignee'?'The assignee is no longer on staff. Your draft is retained. Refresh the team list.':'Update was rejected. Your draft is retained.');
    if (!Number.isSafeInteger(res.revision) || res.revision<=draft.revision || res.id!==id || !globalThis.LynxrFeedback.STATUSES.includes(res.status) || !globalThis.LynxrFeedback.PRIORITIES.includes(res.priority)) throw fbSafeError('Update could not be confirmed. Refresh before retrying; your draft is retained.');
    Object.assign(row,{status:res.status,priority:res.priority,resolutionNote:res.resolution_note||'',actionRef:res.action_ref||'',
      assignedTo:res.assigned_to||null,relatedTo:res.related_to||null,revision:res.revision,resolvedAt:res.resolved_at||null,updatedAt:res.updated_at||null});
    FB_STATE.drafts.delete(id);
    return row;
  } finally { if (FB_STATE.owner===owner && FB_STATE.epoch===epoch) FB_STATE.saving.delete(id); }
}

async function fbLoad() {
  const owner = SB_UID;
  if (!fbOwnerCurrent(owner)) return;
  if (FB_STATE.owner !== owner) { FB_STATE.rows = []; FB_STATE.query = ""; FB_STATE.assignees=[];FB_STATE.workflowReady=false;FB_STATE.drafts=new Map();FB_STATE.saving=new Set();FB_STATE.epoch=(FB_STATE.epoch||0)+1;FB_STATE.loading=false;FB_STATE.loadToken=null;FB_STATE.owner = owner; FB_STATE.loaded = false; }
  const host = document.getElementById("feedback-admin-host");
  if (!host || FB_STATE.loading) return;
  const token=Symbol('feedback-load');FB_STATE.loadToken=token;
  FB_STATE.loading = true;
  FB_STATE.error = "";
  renderFeedbackAdmin();
  try {
    const shared = fbShared();
    let rows;
    try {
      const rpcRows = await sbFetch("/rest/v1/rpc/staff_feedback_list", {
        method: "POST",
        body: JSON.stringify({ p_status: null, p_category: null, p_limit: 200 }),
      });
      if (!fbOwnerCurrent(owner) || FB_STATE.loadToken!==token) return;
      FB_STATE.legacySchema = false;
      rows = Array.isArray(rpcRows) ? rpcRows : [];
    } catch (ex) {
      if (!fbOwnerCurrent(owner) || FB_STATE.loadToken!==token) return;
      const msg = String(ex?.message || ex);
      if (cbError(ex) !== "missing" && !msg.includes("42883") && !msg.includes("PGRST202")) throw ex;
      const rawRows = await sbFetch("/rest/v1/lynxr_feedback?select=id,creator_id,email,kind,message,page,created_at&order=created_at.desc&limit=200");
      if (!fbOwnerCurrent(owner) || FB_STATE.loadToken!==token) return;
      FB_STATE.legacySchema = true;
      rows = Array.isArray(rawRows) ? rawRows : [];
    }
    if (!fbOwnerCurrent(owner) || FB_STATE.loadToken!==token) return;
    FB_STATE.rows = rows.map((r) => shared.normalizeFeedbackRow(r));
    FB_STATE.workflowReady=false;
    try {
      const directory=await sbFetch('/rest/v1/rpc/staff_feedback_assignees',{method:'POST',body:'{}'});
      if (!fbOwnerCurrent(owner) || FB_STATE.loadToken!==token) return;
      FB_STATE.assignees=shared.normalizeAssignees(directory);
      FB_STATE.workflowReady=!FB_STATE.legacySchema && FB_STATE.rows.every(r=>Number.isSafeInteger(r.revision)&&r.revision>0);
    } catch (ex) {
      if(!fbOwnerCurrent(owner)||FB_STATE.loadToken!==token)return;
      FB_STATE.assignees=[];
      if(cbError(ex)==='denied')throw ex;
    }
    FB_STATE.loaded = true;
  } catch (ex) {
    if (!fbOwnerCurrent(owner) || FB_STATE.loadToken!==token) return;
    if(cbError(ex)==='denied') {
      FB_STATE.rows=[];FB_STATE.query='';FB_STATE.drafts=new Map();FB_STATE.assignees=[];FB_STATE.workflowReady=false;
    }
    FB_STATE.error = cbError(ex) === "denied"
      ? "Staff role required to view feedback."
      : 'Could not load feedback. Your drafts are retained. Refresh or sign in again.';
  } finally {
    if(FB_STATE.loadToken!==token)return;
    FB_STATE.loading = false;
    if (!fbOwnerCurrent(owner)) { FB_STATE.rows = []; FB_STATE.query = ""; FB_STATE.drafts=new Map();FB_STATE.saving=new Set();FB_STATE.assignees=[];FB_STATE.workflowReady=false;FB_STATE.owner = null; FB_STATE.loaded = false; const host = document.getElementById("feedback-admin-host"); if(host)host.replaceChildren(); }
    else renderFeedbackAdmin();
  }
}

function fbExportRedacted() {
  if (!fbOwnerCurrent(FB_STATE.owner)) return;
  const host = document.getElementById("feedback-admin-host");
  const msgEl = host?.querySelector("#fb-admin-msg");
  const filtered = fbFilteredRows();
  if (!filtered.length) {
    cbMsg(msgEl, "Nothing matching current filters to export.", "warn");
    return;
  }
  const shared = globalThis.LynxrFeedback;
  if (!shared) { cbMsg(msgEl, "Feedback export unavailable. Reload before trying again.", "bad"); return; }
  const redacted = shared.redactFeedbackForExport(filtered, {normalized:true});
  const payload = JSON.stringify({
    exportedAt: new Date().toISOString(),
    count: redacted.length,
    filters: { status: ["open","all",...shared.STATUSES].includes(FB_STATE.statusFilter) ? FB_STATE.statusFilter : "all", category: ["all",...shared.CATEGORIES,"legacy"].includes(FB_STATE.categoryFilter) ? FB_STATE.categoryFilter : "all",
      platform:['all','ios','web','unknown'].includes(FB_STATE.platformFilter)?FB_STATE.platformFilter:'all',
      priority:['all',...shared.PRIORITIES].includes(FB_STATE.priorityFilter)?FB_STATE.priorityFilter:'all' },
    items: redacted,
  }, null, 2);
  const blob = new Blob([payload], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `lynxr-feedback-redacted-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  cbMsg(msgEl, `Exported ${redacted.length} redacted item${redacted.length === 1 ? "" : "s"} (metadata only; free text and search query excluded).`, "good");
}

function renderFeedbackAdmin() {
  const owner = FB_STATE.owner;
  if (!fbOwnerCurrent(owner)) return;
  const host = document.getElementById("feedback-admin-host");
  if (!host) return;
  const shared = fbShared();
  const all = FB_STATE.rows;
  const openCount = all.filter((r) => r.status === "new" || r.status === "triaged" || r.status === "in_progress").length;
  const newCount = all.filter((r) => r.status === "new").length;
  const bugCount = all.filter((r) => r.category === "bug").length;
  const correctionCount = all.filter((r) => r.category === "correction").length;
  const resolvedCount = all.filter((r) => r.status === "resolved" || r.status === "wont_fix").length;
  const filtered = fbFilteredRows();

  const catOptions = [
    `<option value="all"${FB_STATE.categoryFilter === "all" ? " selected" : ""}>All categories (${all.length})</option>`,
    ...[...shared.CATEGORIES, "legacy"].map((c) => {
      const n = all.filter((r) => r.category === c).length;
      return `<option value="${c}"${FB_STATE.categoryFilter === c ? " selected" : ""}>${escapeHtml(shared.CATEGORY_LABELS[c] || c)} (${n})</option>`;
    }),
  ].join("");

  const statusOptions = [
    `<option value="open"${FB_STATE.statusFilter === "open" ? " selected" : ""}>Open queue (${openCount})</option>`,
    `<option value="all"${FB_STATE.statusFilter === "all" ? " selected" : ""}>All statuses (${all.length})</option>`,
    ...shared.STATUSES.map((s) => {
      const n = all.filter((r) => r.status === s).length;
      return `<option value="${s}"${FB_STATE.statusFilter === s ? " selected" : ""}>${escapeHtml(shared.STATUS_LABELS[s] || s)} (${n})</option>`;
    }),
  ].join("");

  const cardsHtml = filtered.map((row) => {
    const refShort = row.id ? row.id.slice(0, 8) : "unknown";
    const catLabel = shared.CATEGORY_LABELS[row.category] || row.category;
    const statusLabel = shared.STATUS_LABELS[row.status] || row.status;
    const ctxChips = row.context
      ? Object.entries(row.context).map(([k, v]) => `<span class="chip fb-ctx-chip">${escapeHtml(k)}: ${escapeHtml(String(v))}</span>`).join("")
      : "";
    const draft=fbDraft(row),pending=FB_STATE.drafts.has(row.id),stale=pending&&draft.revision!==row.revision;
    const statusSel = shared.STATUSES.map((s) => `<option value="${s}"${draft.status === s ? " selected" : ""}>${escapeHtml(shared.STATUS_LABELS[s] || s)}</option>`).join("");
    const prioSel = shared.PRIORITIES.map((p) => `<option value="${p}"${draft.priority === p ? " selected" : ""}>${escapeHtml(p)}</option>`).join("");
    const disAttr = !FB_STATE.workflowReady || FB_STATE.saving.has(row.id) ? " disabled" : "";
    const team=FB_STATE.assignees.slice();
    if(draft.assignedTo&&!team.some(a=>a.id===draft.assignedTo))team.push({id:draft.assignedTo,label:'Unavailable staff '+draft.assignedTo.slice(0,8)});
    const assignees=`<option value="">Unassigned</option>`+team.map(a=>`<option value="${escapeHtml(a.id)}"${draft.assignedTo===a.id?' selected':''}>${escapeHtml(a.label)}</option>`).join('');

    return `
      <article class="bcard fb-card" data-fb-card="${escapeHtml(row.id)}">
        <div class="fb-card-head">
          <div class="fb-badges">
            <span class="pill fb-ref" title="${escapeHtml(row.id)}">#${escapeHtml(refShort)}</span>
            <span class="pill fb-cat-pill cat-${escapeHtml(row.category)}">${escapeHtml(catLabel)}</span>
            <span class="pill fb-status-pill st-${escapeHtml(row.status)}">${escapeHtml(statusLabel)}</span>
            <span class="pill fb-prio-pill pr-${escapeHtml(row.priority)}">${escapeHtml(row.priority)}</span>
            ${row.rating ? `<span class="pill fb-rating-pill">${row.rating}/5 ★</span>` : ""}
          </div>
          <span class="fb-time">${escapeHtml(fbFmtTime(row.createdAt))}</span>
        </div>
        <div class="fb-msg-body">${escapeHtml(row.message)}</div>
        <div class="fb-meta">
          <span>${row.hasCreator ? "Creator account" : "Detached / legacy"}</span>
          <span>${row.email ? `Reply-to: ${escapeHtml(row.email)}` : "No reply-to"}</span>
          ${row.page ? `<span>Page: ${escapeHtml(row.page)}</span>` : ""}
          ${row.resolvedAt ? `<span>Resolved: ${escapeHtml(fbFmtTime(row.resolvedAt))}</span>` : ""}
        </div>
        ${ctxChips ? `<div class="fb-ctx-row">${ctxChips}</div>` : ""}
        <form class="fb-form" data-fb-id="${escapeHtml(row.id)}">
          <div class="fb-form-grid">
            <label class="ce-field"><span class="lbl">Status</span>
              <select name="status"${disAttr}>${statusSel}</select>
            </label>
            <label class="ce-field"><span class="lbl">Priority</span>
              <select name="priority"${disAttr}>${prioSel}</select>
            </label>
            <label class="ce-field"><span class="lbl">Issue / PR ref</span>
              <input type="text" name="action_ref" maxlength="200" value="${escapeHtml(draft.actionRef)}" placeholder="e.g. PR #42 or LYN-123"${disAttr}>
            </label>
            <label class="ce-field"><span class="lbl">Assigned to</span><select name="assigned_to"${disAttr}>${assignees}</select></label>
            <label class="ce-field"><span class="lbl">Related report UUID</span><input type="text" name="related_to" maxlength="36" value="${escapeHtml(draft.relatedTo)}" placeholder="Optional report UUID"${disAttr}></label>
          </div>
          <label class="ce-field"><span class="lbl">Internal triage / resolution note</span>
            <textarea name="resolution_note" rows="2" maxlength="2000" placeholder="Triage summary or resolution note…"${disAttr}>${escapeHtml(draft.resolutionNote)}</textarea>
          </label>
          ${stale?'<p class="bp-msg show warn">Another update arrived. Your draft is retained against its original revision. Copy your edits or discard the draft before editing the refreshed report.</p>':''}
          <div class="fb-actions">
            <button type="submit" class="btn"${disAttr}${stale?' disabled':''}>Save triage</button>
            ${pending?`<button type="button" class="ghost" data-fb-discard="${escapeHtml(row.id)}"${FB_STATE.saving.has(row.id)?' disabled':''}>Discard local edits</button>`:''}
            <p class="bp-msg" id="fb-msg-${escapeHtml(row.id)}" role="status" aria-live="polite"></p>
          </div>
        </form>
      </article>`;
  }).join("");

  const legacyBanner = !FB_STATE.workflowReady
    ? `<p class="bp-msg cb-msg show warn">Assignment and revision-safe triage are unavailable on this database. The queue is read-only; existing drafts are retained. The reviewed workflow migration must be installed before editing.</p>`
    : "";

  host.innerHTML = `
    <div class="section">
      <div class="fb-head-row">
        <div>
          <h2>Creator feedback</h2>
          <p class="lede">Gawin handles intake, Junsa prioritizes, Kevin remediates. Up to 200 reports are loaded; search and counts cover this view. Exports contain metadata only and exclude report text, internal notes, assignment and search queries.</p>
        </div>
      </div>
      ${legacyBanner}
      <div class="stats">
        <div class="stat"><div class="stat-v">${openCount}</div><div class="stat-k">Open</div></div>
        <div class="stat"><div class="stat-v">${newCount}</div><div class="stat-k">New</div></div>
        <div class="stat"><div class="stat-v">${bugCount}</div><div class="stat-k">Bugs</div></div>
        <div class="stat"><div class="stat-v">${correctionCount}</div><div class="stat-k">Corrections</div></div>
        <div class="stat"><div class="stat-v">${resolvedCount}</div><div class="stat-k">Resolved</div></div>
      </div>
    </div>
    <div class="section">
      <div class="controls fb-controls">
        <input type="search" id="fb-search" value="${escapeHtml(FB_STATE.query)}" placeholder="Search message, ref, stage, email…" aria-label="Search feedback">
        <select id="fb-f-cat" aria-label="Filter feedback by category">${catOptions}</select>
        <select id="fb-f-status" aria-label="Filter feedback by status">${statusOptions}</select>
        <select id="fb-f-platform" aria-label="Filter feedback by platform">${[['all','All platforms'],['ios','iOS'],['web','Web'],['unknown','Unknown platform']].map(([value,label])=>`<option value="${value}"${FB_STATE.platformFilter===value?' selected':''}>${label}</option>`).join('')}</select>
        <select id="fb-f-priority" aria-label="Filter feedback by priority">${[['all','All priorities'],...shared.PRIORITIES.map(value=>[value,value])].map(([value,label])=>`<option value="${value}"${FB_STATE.priorityFilter===value?' selected':''}>${label}</option>`).join('')}</select>
        <button type="button" id="fb-refresh" class="ghost"${FB_STATE.loading ? " disabled" : ""}>${FB_STATE.loading ? "Loading…" : "Refresh"}</button>
        <button type="button" id="fb-export" class="ghost">Export JSON (redacted)</button>
        <button type="button" id="fb-purge" class="ghost"${FB_STATE.legacySchema ? " disabled" : ""}>Purge detached &gt;90d</button>
      </div>
      <p id="fb-admin-msg" class="bp-msg" role="status" aria-live="polite"></p>
      ${FB_STATE.error ? `<p class="empty">${escapeHtml(FB_STATE.error)}</p>` : ""}
      ${!FB_STATE.error && FB_STATE.loading && !FB_STATE.loaded ? `<p class="empty">Loading creator feedback…</p>` : ""}
      ${!FB_STATE.error && FB_STATE.loaded && !filtered.length ? `<p class="empty">No feedback matches the current filter.</p>` : ""}
      <div class="fb-list">${cardsHtml}</div>
    </div>`;

  const searchEl = host.querySelector("#fb-search");
  if (searchEl) {
    searchEl.addEventListener("input", () => {
      FB_STATE.query = searchEl.value;
      const pos = searchEl.selectionStart;
      renderFeedbackAdmin();
      const again = host.querySelector("#fb-search");
      if (again) {
        again.focus();
        if (typeof pos === "number") again.setSelectionRange(pos, pos);
      }
    });
  }
  host.querySelector("#fb-f-cat")?.addEventListener("change", (e) => {
    FB_STATE.categoryFilter = e.target.value;
    renderFeedbackAdmin();
  });
  host.querySelector("#fb-f-status")?.addEventListener("change", (e) => {
    FB_STATE.statusFilter = e.target.value;
    renderFeedbackAdmin();
  });
  host.querySelector("#fb-refresh")?.addEventListener("click", () => fbLoad());
  host.querySelector('#fb-f-platform')?.addEventListener('change',event=>{FB_STATE.platformFilter=event.target.value;renderFeedbackAdmin();});
  host.querySelector('#fb-f-priority')?.addEventListener('change',event=>{FB_STATE.priorityFilter=event.target.value;renderFeedbackAdmin();});
  host.querySelector("#fb-export")?.addEventListener("click", () => fbExportRedacted());
  for(const button of host.querySelectorAll('[data-fb-discard]'))button.addEventListener('click',()=>{
    if(!fbOwnerCurrent(owner)||FB_STATE.saving.has(button.dataset.fbDiscard))return;
    FB_STATE.drafts.delete(button.dataset.fbDiscard);renderFeedbackAdmin();
  });

  const purgeBtn = host.querySelector("#fb-purge");
  if (purgeBtn && !FB_STATE.legacySchema) {
    armDelete(purgeBtn, "Purge detached >90d", async () => {
      const msgEl = host.querySelector("#fb-admin-msg");
      try {
        if (!fbOwnerCurrent(owner)) return;
        const res = await sbFetch("/rest/v1/rpc/staff_purge_detached_feedback", {
          method: "POST",
          body: JSON.stringify({ p_older_than_days: 90 }),
        });
        if (!fbOwnerCurrent(owner)) return;
        const n = Number(res?.deleted || 0);
        await fbLoad();
        cbMsg(host.querySelector("#fb-admin-msg"), `Purged ${n} detached legacy record${n === 1 ? "" : "s"} older than 90 days.`, "good");
      } catch (ex) {
        cbMsg(msgEl, `Purge failed: ${ex?.message || ex}`, "bad", true);
      }
    });
  }

  for (const form of host.querySelectorAll(".fb-form")) {
    const currentRow=FB_STATE.rows.find(r=>r.id===form.dataset.fbId);
    if(!currentRow)continue;
    const remember=()=>{if(fbOwnerCurrent(owner)&&!FB_STATE.saving.has(currentRow.id))fbRememberForm(form,currentRow);};
    form.addEventListener('input',remember);form.addEventListener('change',remember);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!FB_STATE.workflowReady || !fbOwnerCurrent(owner)) return;
      const id = form.dataset.fbId;
      const btn = form.querySelector('button[type="submit"]');
      const msgEl = form.querySelector(".bp-msg");
      if(FB_STATE.saving.has(id))return;
      fbRememberForm(form,currentRow);
      if (btn) btn.disabled = true;
      for(const field of form.elements)field.disabled=true;
      cbMsg(msgEl, "Saving…", "");
      try {
        const res = await fbSaveDraft(owner,id);
        if (!fbOwnerCurrent(owner)) return;
        if(!res)return;
        renderFeedbackAdmin();
        const savedMsg = host.querySelector(`#fb-msg-${CSS.escape(id)}`);
        cbMsg(savedMsg || host.querySelector("#fb-admin-msg"), `Saved (${shared.STATUS_LABELS[res.status] || res.status}).`, "good");
      } catch (ex) {
        if(!fbOwnerCurrent(owner))return;
        const currentMessage=host.querySelector(`#fb-msg-${CSS.escape(id)}`)||host.querySelector('#fb-admin-msg');
        cbMsg(currentMessage || msgEl, ex?.feedbackSafe===true ? ex.message : 'Save could not be confirmed. Your draft is retained. Refresh before retrying.', "bad", true);
        for(const field of form.elements)field.disabled=!FB_STATE.workflowReady;
      }
    });
  }
}

// ---------- Sending a brief to roster creators ----------
// Two source kinds share one delivery path: campaign briefs (agencySendDoc,
// below) and legacy picked-video briefs (briefSendDoc, step 16) both produce
// the identical doc shape, so everything from here down needs no change
// between them.

/** THE ONE DEFINITION of what leaves the agency for a creator's ACCOUNT.
    Read alongside campaignDocHtml just above — that is what a creator sees on
    paper, this is what a creator sees in their own lynxr account, and the two
    must stay in step. An ALLOWLIST, field by field: a column added to
    lynxr_campaign_formats later cannot leak through here, because nothing
    here is a spread.

    client.features rides alongside name/sells/audience — the owner's call,
    2026-09-22: the scripts already name the product's features in their own
    beats, so withholding the list from the brief page was inconsistent with
    what a creator can already read in the script itself. Everything else off
    brand_context (audienceNotes, painPoints, habits, goals, tone, cta,
    valueProps, product, site, notes) stays withheld — that's the agency's
    strategy material, not filming instructions.

    Explicitly absent, and never add: fit, fit_reason, strategy_note,
    internal_note, campaign.internal_notes, regen_note, status, analysis,
    f.source's transcript, shots and tags, every other brand_context key, and
    anything at all off lynxr_videos or the client's posts / blueprints /
    avatar.

    f.source.clip and f.source.cover ARE sent (owner, 2026-09-24: brief videos
    play "native to lynxr"): public lynxr-clips / lynxr-covers objects of the
    post's own video and a frame of it, which the creator's native player
    needs. Nothing the agency wrote. */
function agencySendDoc(campaign, formats, client, prev) {
  const bc = campaign.brand_context || {};
  /* `prev` is the doc creators already have (absent on a first send). A format still in this
     campaign but not ready right now — regenerating, re-queued after "Replace link", or a retry that
     failed — keeps the version creators already have instead of vanishing from their brief. prev's
     formats were built by this same function, so the allowlist below still holds for them. A format
     staff DELETED is not in `formats` at all, so it does leave. Order stays the campaign's. */
  const had = new Map((prev?.formats || []).filter((x) => x && x.id).map((x) => [x.id, x]));
  const done = formats.filter((f) => f.status === "done" || had.has(f.id));
  return {
    v: 1,
    campaign_id: campaign.id,
    client: {
      name: bc.name || client?.company || "",
      sells: bc.description || "",
      audience: bc.audience || "",
      features: Array.isArray(bc.features) ? bc.features.filter(Boolean) : [],
    },
    title: campaign.name || "",
    instructions: campaign.instructions || "",
    sent_at: new Date().toISOString(),
    formats: done.map((f) => {
      if (f.status !== "done") return had.get(f.id);
      const v = cbView(f);
      const scratch = cbIsScratch(f);
      const out = {
        id: f.id,
        title: v.title || "",
        source_url: f.source_url || "",
        needs: cbNeedsAll(f),
        setting: v.setting || "",
        lighting: v.lighting || "",
        framing: v.framing || "",
        audio: v.audio || "",
        hook: v.hook || "",
        // written from scratch: no worker ever set `delivery`, so it follows the words (silent when no beat is said)
        delivery: scratch ? ((v.beats || []).some((b) => String(b.say || "").trim()) ? "spoken" : "silent") : (v.delivery || ""),
        // + `note` on a beat that has one (cbBeatsWithNotes): the note staff wrote for creators there.
        beats: cbBeatsWithNotes(f, (b) => ({ t: b.t || "", say: b.say || "", do: b.do || "", show: b.show || "" })),
        caption: v.caption || "",
        note: v.creator_note || "",
      };
      // Named fields, not a spread: the allowlist above still holds. A loaded format carries its clip and
      // cover as top-level aliases (CB_FULL selects `clip:source->>clip, cover:source->>cover` and never
      // `source` itself), so read those first. Reading only `f.source` sent every campaign brief WITHOUT
      // its clip until 2026-09-25, and creators waited on pipeline/brief_clips.py to fill it in.
      const src = f.source || {};
      const clip = typeof f.clip === "string" && f.clip ? f.clip : src.clip;
      const cover = typeof f.cover === "string" && f.cover ? f.cover : src.cover;
      if (typeof clip === "string" && clip) out.clip = clip;
      if (typeof cover === "string" && cover) out.cover = cover;
      // creator.js: no video panel, ON SCREEN lines shown on spoken beats, no "Add to my library". Only on such a
      // format, so every snapshot already sent reads exactly as before.
      if (scratch) out.from_scratch = true;
      return out;
    }),
  };
}

/** A legacy script's beats as the sent doc carries them ({ t, say, do, show }): briefSendDoc's own
    mapping, shared with the files-on-beats rows (bfbFormats) so the fingerprints staff place against
    are made from exactly the words creators receive. */
function agDocBeats(s) {
  const mode = agScriptMode(s);
  return (s.beats || []).map((bt) => {
    const p = agBeatParse(bt, mode);
    return { t: p.t || "", say: p.say?.v || "", do: p.do?.v || "", show: p.show?.v || "" };
  });
}

/** Same delivery, second source (A1): a legacy picked-video brief, sent
    through the identical doc shape agencySendDoc produces above, so the
    creator side needs no branch on where a brief came from.

    Sends no database statistics — no views, likes, comments, engagement_rate,
    data_source, format_type, hook_pattern, niche_category, target_audience —
    those are the agency's asset (decision 5). The video's URL and its own
    caption (row.title) are all a creator needs to find it. Also never sends
    rec.ctx.avatar, rec.ctx.avatarParts or rec.ctx._avatarWords — avatar
    material is internal, same as agencySendDoc's brand_context exclusions.

    client.sells reads the CLIENT's saved description, not rec.ctx.brand (that
    key is the brand's *name*, not a description of what it sells).
    client.features rides alongside name/sells/audience for the same reason
    agencySendDoc's does — the owner's 2026-09-22 amendment to decision 5 is
    the doc shape's rule, not a campaign-only exception, and the two send
    paths are meant to produce identical shapes. */
function briefSendDoc(rec, client) {
  const ctx = rec.ctx || {};
  const briefs = client?.briefs || [];
  const idx = briefs.findIndex((b) => b.id === rec.id);
  const label = idx >= 0 ? `Brief ${briefs.length - idx}` : "Brief";
  return {
    v: 1,
    client: {
      name: rec.company || client?.company || "",
      sells: client?.ctx?.description || "",
      audience: ctx.audience || "",
      features: Array.isArray(client?.ctx?.feats) ? client.ctx.feats.filter(Boolean) : [],
    },
    title: label,
    instructions: "",
    sent_at: new Date().toISOString(),
    formats: (rec.items || []).map((row, i) => {
      const s = agScriptFor(row, ctx, i);
      const mode = agScriptMode(s);
      const beats = agDocBeats(s);
      return {
        id: row.url || String(i),
        title: s.heading || "",
        source_url: row.url || "",
        needs: [],
        setting: "", lighting: "", framing: "", audio: "",
        hook: s.hook || "",
        delivery: mode === "silent" ? "silent" : "spoken",
        beats,
        caption: row.title || "",
        note: "",
      };
    }),
  };
}

/** Send (or re-send) a doc to one or more accepted roster creators.
    Re-sending with the same briefId overwrites the snapshot in place — same
    row, `resolution=merge-duplicates` — rather than creating a second brief,
    and un-revokes anyone in creatorIds who had been unsent. */
async function agSend(doc, sourceKind, sourceId, creatorIds, briefId) {
  briefId = briefId || newId();
  const [client_name, title] = [doc.client?.name || "", doc.title || ""];
  await sbFetch("/rest/v1/lynxr_agency_briefs", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({
      id: briefId, client_name, title, doc,
      source_kind: sourceKind, source_id: String(sourceId), sent_by: SB_UID,
    }),
  });
  await sbFetch("/rest/v1/lynxr_agency_deliveries", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(creatorIds.map((creator_id) => ({ brief_id: briefId, creator_id, revoked_at: null }))),
  });
  return briefId;
}

/** Who a source (one campaign or one legacy brief) has been sent to, mapped
    back to a roster address via the cached ROSTER. PostgREST embeds the
    deliveries through the foreign key in one round trip. */
async function agSentFor(sourceKind, sourceId) {
  // Deliberately does NOT map creator_id -> address here: ROSTER and this
  // fetch are kicked off together (renderCampaignView/renderBriefViewer) and
  // may resolve in either order, so baking the lookup in at fetch time could
  // freeze in a blank email if ROSTER lands second. cbSentListHtml resolves
  // the address at PAINT time instead, off whatever ROSTER holds then.
  // `doc` is the snapshot creators have: the Sent to list compares it with this page, and Update/Send carry in-progress formats over from it.
  return sbFetch(`/rest/v1/lynxr_agency_briefs?source_kind=eq.${encodeURIComponent(sourceKind)}`
    + `&source_id=eq.${encodeURIComponent(String(sourceId))}`
    + `&select=id,created_at,doc,lynxr_agency_deliveries(creator_id,sent_at,revoked_at)`);
}

/** A RENAME REACHES CREATORS STRAIGHT AWAY (owner, 2026-09-25: "when i change the name of brief, have it
    change on the creator side that has the brief as well even if it was already sent out"). Everything
    else a creator has is a snapshot that moves only on Update; the name is the one exception. Only the
    title moves — the row's `title` column (the creator's brief list, via my_agency()) and `doc.title`
    (the brief page, via my_agency_brief()) — so edits staff have NOT sent yet stay unsent, and
    sent_at (their "version is from" date) is left alone. Rows are read fresh, not from AG_SENT, so a
    doc another staff member just updated is not written back stale. Returns how many copies changed
    and how many could not be. RLS: "staff update agency briefs" (agency_roster.sql). */
async function agRenameSent(sourceKind, sourceId, title) {
  let rows;
  try { rows = await agSentFor(sourceKind, sourceId); } catch { return { renamed: 0, failed: -1 }; }
  let renamed = 0, failed = 0;
  for (const r of rows || []) {
    if (!r || !r.id || !r.doc || typeof r.doc !== "object" || r.doc.title === title) continue;
    try {
      await sbFetch(`/rest/v1/lynxr_agency_briefs?id=eq.${encodeURIComponent(r.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ title, doc: { ...r.doc, title } }),
      });
      renamed += 1;
    } catch { failed += 1; }
  }
  return { renamed, failed };
}

const agUnsend = (briefId, creatorId) => sbFetch(
  `/rest/v1/lynxr_agency_deliveries?brief_id=eq.${encodeURIComponent(briefId)}&creator_id=eq.${encodeURIComponent(creatorId)}`,
  { method: "PATCH", body: JSON.stringify({ revoked_at: new Date().toISOString() }) });

const agUnsendAll = (briefId) => sbFetch(
  `/rest/v1/lynxr_agency_deliveries?brief_id=eq.${encodeURIComponent(briefId)}&revoked_at=is.null`,
  { method: "PATCH", body: JSON.stringify({ revoked_at: new Date().toISOString() }) });

// ---- Updating a brief that was already sent (owner, 2026-09-23: "allow the agency side the edit
// the scripts and briefs, dont allow the creators to"). A sent brief is a SNAPSHOT
// (lynxr_agency_briefs.doc) that my_agency_brief() hands a creator on every open, so rewriting that
// one column is the whole mechanism: no delivery row changes, nobody unsent is sent it again. ----

/** A doc as one comparable string. Keys are sorted at every level because the stored copy comes
    back from a jsonb column, which does not keep the order agencySendDoc/briefSendDoc wrote them
    in — a plain JSON.stringify would call every sent brief "edited". Keys holding undefined are
    skipped, as JSON drops them on the way in. */
/** Fields on a sent format that nobody at the agency writes: the clip lynxr plays, its cover, and
    the fetch state pipeline/brief_clips.py keeps. The worker fills them in AFTER a send. So a send or
    Update carries them over from the version creators already have (same format id AND the same
    link — a replaced link needs a new clip), and agDocSig ignores them, so a clip arriving never reads
    as "Edited since they got it" and never moves updated_at. */
const AG_CLIP_KEYS = ["clip", "cover", "clip_state", "clip_tries"];
function agCarryClips(formats, prevFormats) {
  const had = new Map((prevFormats || []).filter((x) => x && x.id).map((x) => [x.id, x]));
  return (formats || []).map((f) => {
    const p = f && had.get(f.id);
    if (!p || p.source_url !== f.source_url || f.clip) return f;
    const out = { ...f };
    for (const k of AG_CLIP_KEYS) if (p[k] !== undefined && (out[k] === undefined || out[k] === "")) out[k] = p[k];
    return out;
  });
}
function agDocCanon(v) {
  if (Array.isArray(v)) return `[${v.map(agDocCanon).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort()
      .map((k) => `${JSON.stringify(k)}:${agDocCanon(v[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}
/** Everything a creator can read, minus the two stamps ABOUT the doc (sent_at, updated_at). Two
    docs with the same sig are the same version. "" for no doc. */
function agDocSig(doc) {
  if (!doc) return "";
  const { sent_at: _sent, updated_at: _updated, ...rest } = doc;
  if (Array.isArray(rest.formats)) {
    rest.formats = rest.formats.map((f) => {
      if (!f || typeof f !== "object") return f;
      const g = { ...f };
      for (const k of AG_CLIP_KEYS) delete g[k];
      return g;
    });
  }
  return agDocCanon(rest);
}
/** The stamps a creator's copy carries. First send (no prev): the doc as built. Any later write
    over an existing snapshot (Update, or Send again): sent_at stays the original, and updated_at
    moves only when something a creator can read actually changed — so "Updated <date>" on their
    brief page (creator.js renderLynxBrief) never marks a re-send that changed nothing. */
function agStampDoc(doc, prev) {
  if (!doc) return null;
  if (!prev) return doc;
  const out = { ...doc, sent_at: prev.sent_at || doc.sent_at, formats: agCarryClips(doc.formats, prev.formats) };
  delete out.updated_at;
  if (agDocSig(out) !== agDocSig(prev)) out.updated_at = new Date().toISOString();
  else if (prev.updated_at) out.updated_at = prev.updated_at;
  return out;
}
/** THE LINK CREATORS OPEN (owner, 2026-10-31: "a direct link I can give to all the creators. It goes to their respective
    accounts for the right brief for that week"; plan ~/.claude/plans/agency-brief-share-link.md). One link per client,
    /?lynx=<loose key of the SENT snapshot's client name>, which is exactly the client_name my_agency() hands creators, so
    it matches what the creator app groups by even when a brand name differs from the company. creator.js opens each
    creator's newest brief from that client, so the same link works every week and can be pinned in Discord. It grants
    nothing: a creator only ever sees what was sent to them. AG_LINK_PER_BRIEF adds &brief=<id>: exactly this brief. */
const AG_LINK_PER_BRIEF = false;
function agCreatorLink(doc, briefId) {
  const key = rostBrandKey(doc?.client?.name);
  if (!key) return "";
  return `${location.origin}/?lynx=${encodeURIComponent(key)}${AG_LINK_PER_BRIEF && briefId ? `&brief=${encodeURIComponent(briefId)}` : ""}`;
}
/** Same shape as cbErrorSentence, plus the one error specific to sending: a
    403 on the deliveries insert means the target rostered address is not
    (or is no longer) an accepted member — the RLS policy in
    agency_roster.sql refuses the insert outright rather than silently
    dropping it. */
function agSendErrorSentence(ex) {
  const kind = cbError(ex);
  if (kind === "missing") return "Sending isn't installed yet — run supabase/agency_roster.sql in the Supabase SQL editor.";
  if (/^401\b/.test(String(ex?.message || ""))) return "You've been signed out, so nothing was sent. Reload the page, sign in and send again.";
  if (kind === "denied") return "That creator has not accepted the invite yet.";
  return "Couldn't send — check the connection and try again.";
}

// ---------- The send panel + sent-to list (steps 8/9, reused verbatim by the
// legacy brief viewer in step 16) ----------
// Shared by the campaign view and renderBriefViewer, keyed by
// sourceKind/sourceId so the two never collide in CB_SEND_OPEN or AG_SENT.
// Not a modal: the agency app has none for this, and confirm() is forbidden —
// every unsend below is the existing two-click armDelete pattern instead.

/** True while the open Send panel is drawing the roster picker — and with it the files block. Mirrors
    cbSendPanelHtml's own branches (open; roster loaded, which also means no ROSTER_ERR; at least one
    accepted creator), so exactly one copy of bfSectionHtml is on the page at any time. */
function cbSendShowsFiles(sourceKind, sourceId) {
  return CB_SEND_OPEN.has(agSentKey(sourceKind, sourceId))
    && !ROSTER_ERR && ROSTER !== null && rostAccepted().length > 0;
}

/** The page head's send button. Closed: the primary "Send to creators", which opens the panel. Open: a plain Close (owner,
    2026-11-03: a CM ticked a brand, pressed "Send to creators" again to send, and that closed the panel with nothing sent;
    the panel's own Send sat 1,400px down, past the roster and the files). The one way to send is the panel's bar. */
function cbSendToggleHtml(sourceKind, sourceId, disabled = false) {
  return CB_SEND_OPEN.has(agSentKey(sourceKind, sourceId))
    ? `<button type="button" class="ghost cb-send-btn" id="cb-send-toggle" aria-expanded="true">Close</button>`
    : `<button type="button" class="btn cb-send-btn" id="cb-send-toggle" aria-expanded="false"${disabled ? " disabled" : ""}>${CB_ICON.send}<span>Send to creators</span></button>`;
}

/** The inline "Send this brief to" panel. `briefBrands`: the names this brief's own brand goes by (its client's
    company, its brand name). They mark that brand's button and chips; nothing is ticked because of them. */
function cbSendPanelHtml(sourceKind, sourceId, briefBrands = []) {
  const key = agSentKey(sourceKind, sourceId);
  if (!CB_SEND_OPEN.has(key)) return "";
  if (ROSTER_ERR === "missing") {
    return `<div class="section cb-send-panel">
      <p class="note">Sending isn't installed yet — run <code>supabase/agency_roster.sql</code> in the Supabase SQL editor.</p>
    </div>`;
  }
  if (ROSTER_ERR === "migrate") {
    return `<div class="section cb-send-panel">
      <p class="note">Sending needs one more update — run <code>supabase/roster_invite_by_email.sql</code> in the Supabase SQL editor.</p>
    </div>`;
  }
  if (ROSTER === null) {
    return `<div class="section cb-send-panel">
      <div class="loader" role="status" aria-live="polite">${loaderMark()}
        <div class="loader-text"><div class="lbl">Loading the roster…</div></div></div>
    </div>`;
  }
  const accepted = rostAccepted();
  if (!accepted.length && CM_MODE && !CM_MANAGER) {   // a manager gets the staff sentence below
    const co = escapeHtml(briefBrands[0] || "this company");
    if (!CM_CAN_INVITE) {   // supabase/cm_creators.sql not run yet: only staff can invite
      return `<div class="section cb-send-panel">
      <p class="note">None of ${co}'s creators are on the roster yet. Ask Lynx Media Group to invite them with ${co} as their brand.</p>
    </div>`;
    }
    return `<div class="section cb-send-panel">
      <p class="note">None of ${co}'s creators have accepted yet. Invite them, and they show up here once they accept.</p>
      <button type="button" class="ghost" id="cb-send-goto-crew">Go to Creators</button>
    </div>`;
  }
  if (!accepted.length) {
    return `<div class="section cb-send-panel">
      <p class="note">Nobody has accepted a Lynx invite yet — invite them on the Creators tab.</p>
      <button type="button" class="ghost" id="cb-send-goto-roster">Go to Creators</button>
    </div>`;
  }
  const already = new Set((AG_SENT.get(key)?.rows || [])
    .flatMap((b) => (b.lynxr_agency_deliveries || []).filter((d) => !d.revoked_at).map((d) => d.creator_id)));
  const picked = CB_SEND_PICKS.get(key);
  const isOn = (id) => (picked ? picked.has(id) : already.has(id));
  /* BY BRAND (owner, 2026-10-05: "have a button that allows you to click on OncourseAI creators … Or two, have the
     brand they are working for next to their names"). Both: a chip per brand beside each name, and one button per brand
     above the list (rostBrandGroups). A button ticks all of that brand's creators, or unticks them when all are ticked
     already; cbSendPaintGroups shows all / some / none. This brief's own brand is marked and listed first but never
     ticked for you: the brand is a label typed at invite time and can be out of date, and a brief sent to the wrong
     creators is worse than one more click. A creator with several brands sits in each of them. */
  const { groups, byId, briefKeys } = rostBrandGroups(accepted, briefBrands);
  const groupsHtml = groups.some((g) => g.key !== ROST_NO_BRAND)
    ? `<div class="cb-send-groups" role="group" aria-label="Select creators by brand">
      ${groups.map((g) => `<button type="button" class="ghost cb-send-group${briefKeys.has(g.key) ? " is-brief" : ""}" data-brand="${escapeHtml(g.key)}" aria-pressed="false">
        <span class="cb-grp-box" aria-hidden="true"></span>
        <span class="cb-grp-name">${g.key === ROST_NO_BRAND ? "No brand" : `${escapeHtml(g.name)} creators`}</span>
        <span class="cb-grp-n">${g.ids.length}</span>${briefKeys.has(g.key) ? `<span class="cb-grp-tag">this brief</span>` : ""}
      </button>`).join("")}
    </div>`
    : CM_MODE && !CM_MANAGER ? "" : `<p class="note cb-send-groups-none">Add a brand to each creator on the Creators tab to pick them by brand here.</p>`;
  const chips = (id) => (byId.get(id) || []).map((b) =>
    `<span class="chip cb-brand-chip${briefKeys.has(b.key) ? " is-brief" : ""}">${escapeHtml(b.name)}</span>`).join("");
  const brandsAttr = (id) => escapeHtml((byId.get(id) || []).map((b) => b.key).join(" ") || ROST_NO_BRAND);
  return `<div class="section cb-send-panel">
    <h3>Send this brief to</h3>
    <p class="note">They get this brief as it is now. If you edit it later, send it again and they get the new version.</p>
    ${groupsHtml}
    <div class="rost-picker">
      ${accepted.map((r) => `<label class="rost-pick-row">
        <input type="checkbox" class="cb-send-pick" value="${escapeHtml(r.creator_id)}" data-brands="${brandsAttr(r.creator_id)}"${isOn(r.creator_id) ? " checked" : ""}>
        <span class="rost-pick-who">${escapeHtml(r.display_name || r.email)}${chips(r.creator_id)} <span class="lbl">${escapeHtml(r.email)}</span></span>
      </label>`).join("")}
    </div>
    ${cbSendShowsFiles(sourceKind, sourceId) ? bfSectionHtml(sourceKind, sourceId, { inSend: true }) : ""}
    <div class="cb-send-bar">
      <div class="bp-actions">
        <button type="button" class="btn" id="cb-send-go" disabled>Send to 0 creators</button>
        <button type="button" class="ghost" id="cb-send-cancel">Cancel</button>
      </div>
      <p class="bp-msg cb-msg" id="cb-send-msg" role="status" aria-live="polite"></p>
    </div>
  </div>`;
}

/** The pick boxes of one brand group in the open send panel. Matched in script, not with a CSS attribute selector, so
    a brand key in any alphabet needs no escaping. */
function cbSendGroupBoxes(root, brandKey) {
  return [...root.querySelectorAll(".cb-send-pick")].filter((c) => (c.dataset.brands || "").split(" ").includes(brandKey));
}
/** Each brand button's state from the ticks as they are now: aria-pressed "true" (all), "mixed" (some), "false" (none),
    and its count, which is "3", or "2 of 3" while only some are ticked. The box in the button paints the state, so it
    reads without colour. */
function cbSendPaintGroups(root) {
  root.querySelectorAll(".cb-send-group").forEach((btn) => {
    const boxes = cbSendGroupBoxes(root, btn.dataset.brand);
    const on = boxes.filter((c) => c.checked).length;
    btn.setAttribute("aria-pressed", on === 0 ? "false" : on === boxes.length ? "true" : "mixed");
    const n = btn.querySelector(".cb-grp-n");
    if (n) n.textContent = on > 0 && on < boxes.length ? `${on} of ${boxes.length}` : String(boxes.length);
  });
}

/** "Posts made for this brief" (supabase/brief_match.sql, plan lynxr-loop-v2.md Part 2): the tracked posts the match lane linked to
    this brief, under its Sent to list. Staff only (the RPC refuses anyone else), and drawn only once the RPC answered with an
    array: before the SQL is applied the section is absent, never an error. Views are the day-7 reading when there is one. */
function cbBriefPostsHtml(entry) {
  if (!entry || !Array.isArray(entry.posts)) return "";
  const byId = new Map((ROSTER || []).map((r) => [r.creator_id, r.email]));
  const how = (p) => {
    const title = p.format_title ? `“${p.format_title}”` : "";
    if (p.path === "script") return "From their script";
    if (p.path === "format") return title ? `Matched ${title}` : "Matched a format no longer in this brief";
    if (p.path === "brief") return p.format_id && title ? `Made for this brief · ${title}` : "Made for this brief · format not known";
    if (p.path === "staff") return "Linked by staff";
    return "";
  };
  const views = (p) => (p.views7 != null ? `${fmt(p.views7)} views a week in`
    : p.views != null ? `${fmt(p.views)} views so far` : "No views read yet");
  const plat = (v) => (v === "tiktok" ? "TikTok" : v === "instagram" ? "Instagram" : String(v || ""));
  const rows = entry.posts.map((p) => {
    const href = safeUrl(p.url);
    return `<article class="bcard cb-sent-row">
        <div class="bcard-main minw0">
          <div class="bcard-title">${escapeHtml(byId.get(p.creator_id) || "—")} · ${escapeHtml(plat(p.platform))}</div>
          <div class="lbl">posted ${escapeHtml(String(p.posted_at || "").slice(0, 10))} · ${escapeHtml(views(p))} · ${escapeHtml(how(p))}</div>
        </div>
        ${href ? `<a class="ghost" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">Open</a>` : ""}
      </article>`;
  }).join("");
  return `<div class="cb-sent-list cb-brief-posts">
    <div class="sec-head"><h3>Posts made for this brief</h3></div>
    ${entry.posts.length ? rows : `<p class="note">No posts matched to this brief yet.</p>`}
  </div>`;
}

/** "Sent to" list: one row per delivery, an Unsend on each live one, plus
    Unsend for everyone. Visible whenever there's anything to show, whether or
    not the send panel itself is open. Shows nothing about whether a creator
    opened or copied a brief — there is no such data, and there must not be
    (decision 7). */
function cbSentListHtml(sourceKind, sourceId, getDoc) {
  const entry = AG_SENT.get(agSentKey(sourceKind, sourceId));
  if (!entry || entry.error || !entry.rows.length) return "";
  const byId = new Map((ROSTER || []).map((r) => [r.creator_id, r.email]));
  const deliveries = entry.rows.flatMap((b) => (b.lynxr_agency_deliveries || [])
    .map((d) => ({ ...d, briefId: b.id, email: byId.get(d.creator_id) || "" })));
  if (!deliveries.length) return "";
  deliveries.sort((a, b) => new Date(b.sent_at) - new Date(a.sent_at));
  const anyLive = deliveries.some((d) => !d.revoked_at);
  /* WHAT THEY SEE. No Update button (owner, 2026-10-31: "get rid of the update button … I can just press the
     Send to Creators button again"): Send again rewrites the one snapshot every live creator reads (agSend with
     the existing briefId). `stale` compares this page with that snapshot WHEN THIS LIST IS DRAWN, so the note
     only says "older" when that was true at draw time. getDoc is the caller's sendDoc (renderCampaignView /
     renderBriefViewer). */
  const liveRow = entry.rows.find((b) => (b.lynxr_agency_deliveries || []).some((d) => !d.revoked_at)) || null;
  let stale = false;
  if (liveRow?.doc && getDoc) {
    try { stale = agDocSig(getDoc(liveRow.doc)) !== agDocSig(liveRow.doc); } catch { stale = false; }
  }
  const theirs = liveRow
    ? String(liveRow.doc?.updated_at || liveRow.doc?.sent_at || liveRow.created_at || "").slice(0, 10) : "";
  /* THE CREATOR LINK (plan agency-brief-share-link.md): only while someone has this brief, under the heading. One ghost
     button; Send to creators stays the page's one ink button. */
  const link = liveRow ? agCreatorLink(liveRow.doc, liveRow.id) : "";
  const linkName = rostBrandTidy(liveRow?.doc?.client?.name || "").replace(/\s+campaign$/i, "");
  return `<div class="section cb-sent-section">
    <div class="sec-head"><h3>Sent to</h3>
      ${anyLive ? `<button type="button" class="ghost danger cb-unsend-all" data-brief="${escapeHtml(deliveries[0].briefId)}">Unsend for everyone</button>` : ""}
    </div>
    ${link ? `<div class="cb-link">
      <div class="minw0"><div class="lbl">Link for creators</div><code class="cb-link-url" id="cb-link-url">${escapeHtml(link)}</code></div>
      <button type="button" class="ghost" id="cb-link-copy" data-url="${escapeHtml(link)}">Copy link</button>
    </div>
    <p class="note cb-link-note">${AG_LINK_PER_BRIEF
      ? "Opens this brief for each creator it was sent to."
      : `Each creator who opens it lands on the newest ${escapeHtml(linkName || "client")} brief you sent them, so the same link works every week. Pin it in Discord.`}</p>
    <p class="bp-msg cb-msg" id="cb-link-msg" role="status" aria-live="polite"></p>` : ""}
    ${liveRow ? `<p class="note cb-push-note">${stale
        ? "Edited since they got it — they still see the older version until you press Send to creators again."
        : "Edits here reach them when you press Send to creators again."}${theirs ? ` Their version is from ${escapeHtml(theirs)}.` : ""}</p>` : ""}
    ${anyLive ? `<p class="note">Unsending removes it from their app. Anything they already copied into their own library stays theirs.</p>` : ""}
    <div class="cb-sent-list">
      ${deliveries.map((d) => `<article class="bcard cb-sent-row">
        <div class="bcard-main minw0">
          <div class="bcard-title">${escapeHtml(d.email || "—")}</div>
          <div class="lbl">${d.revoked_at ? `unsent ${escapeHtml(String(d.revoked_at).slice(0, 10))}` : `sent ${escapeHtml(String(d.sent_at).slice(0, 10))}`}</div>
        </div>
        ${d.revoked_at
          ? `<span class="chip bad">unsent</span>`
          : `<button type="button" class="ghost danger cb-unsend" data-brief="${escapeHtml(d.briefId)}" data-creator="${escapeHtml(d.creator_id)}">Unsend</button>`}
      </article>`).join("")}
    </div>
    ${cbBriefPostsHtml(entry)}
  </div>`;
}

/** Binds the send panel + sent-to list rendered by the two functions above.
    `getDoc()` builds the payload only when Send is actually pressed — never
    ahead of time, so a page that never opens the panel never calls it.
    `repaint()` is the caller's own keep-scroll repaint (renderBriefsKeepScroll
    for the campaign view, its equivalent for the legacy brief viewer). */
function cbBindSend(host, sourceKind, sourceId, getDoc, repaint, msgId = "cb-view-msg") {
  const key = agSentKey(sourceKind, sourceId);
  const msgEl = () => document.getElementById(msgId);

  document.getElementById("cb-send-toggle")?.addEventListener("click", () => {
    if (CB_SEND_OPEN.has(key)) { CB_SEND_OPEN.delete(key); CB_SEND_PICKS.delete(key); } else CB_SEND_OPEN.add(key);
    // CM mode re-reads on every open, so a creator who accepted after this page loaded is offered (rostLoad compares
    // what the panel shows before and after, and cbSendRosterChanged repaints only if it changed). Staff: as before.
    if (CB_SEND_OPEN.has(key) && (CM_MODE || (ROSTER === null && !ROSTER_ERR))) rostLoad();
    repaint();
  });
  document.getElementById("cb-send-cancel")?.addEventListener("click", () => {
    CB_SEND_OPEN.delete(key);
    CB_SEND_PICKS.delete(key);
    repaint();
  });
  document.getElementById("cb-send-goto-roster")?.addEventListener("click", () => activateTab("tab-roster"));
  document.getElementById("cb-send-goto-crew")?.addEventListener("click", () => cmGotoCreators(CLIENT_VIEW?.id));

  const updateGo = () => {
    const n = host.querySelectorAll(".cb-send-pick:checked").length;
    const go = document.getElementById("cb-send-go");
    if (go) { go.disabled = n === 0; go.textContent = `Send to ${cbPlural(n, "creator", "creators")}`; }
  };
  host.querySelectorAll(".cb-send-pick").forEach((cb) => cb.addEventListener("change", () => {
    CB_SEND_PICKS.set(key, new Set([...host.querySelectorAll(".cb-send-pick:checked")].map((c) => c.value)));
    updateGo();
    cbSendPaintGroups(host);
  }));
  /* Brand buttons (cbSendPanelHtml). Setting .checked from script fires no change event, so the three things a tick
     does are done here by hand: save the ticks (a repaint keeps them), repaint the buttons, update the Send count.
     All of the brand ticked: untick them. Otherwise: tick them all. */
  host.querySelectorAll(".cb-send-group").forEach((btn) => btn.addEventListener("click", () => {
    const boxes = cbSendGroupBoxes(host, btn.dataset.brand);
    if (!boxes.length) return;
    const on = !boxes.every((c) => c.checked);
    for (const c of boxes) c.checked = on;
    CB_SEND_PICKS.set(key, new Set([...host.querySelectorAll(".cb-send-pick:checked")].map((c) => c.value)));
    updateGo();
    cbSendPaintGroups(host);
  }));
  updateGo();
  cbSendPaintGroups(host);

  document.getElementById("cb-send-go")?.addEventListener("click", async (e) => {
    const go = e.currentTarget;
    const creatorIds = [...host.querySelectorAll(".cb-send-pick:checked")].map((c) => c.value);
    if (!creatorIds.length || go.disabled) return;
    // NEVER A SILENT SEND (2026-11-03): the button is off from the first await, and every way out either sends, says
    // why it didn't, or closes the panel with a sentence. A throw anywhere lands in the catch below.
    go.disabled = true;
    const goBack = (text) => { go.disabled = false; cbMsg(document.getElementById("cb-send-msg"), text, "bad", true); };
    const done = (text) => {        // the panel closes; the sentence goes under the page head, scrolled to if it is off screen
      CB_SEND_OPEN.delete(key);
      CB_SEND_PICKS.delete(key);
      repaint();
      cbMsg(msgEl(), text, "good");
      msgEl()?.scrollIntoView({ block: "nearest" });
    };
    let sent = false;
    try {
      // What creators get is built from this page's copy: every edit on it must be saved first (AUTOSAVE).
      if (sourceKind === "campaign" && !(await cbOutboxFlushCampaign(sourceId))) { goBack(CB_UNSAVED_SEND); return; }
      // Sending again over an existing snapshot is an update too: keep in-progress formats
      // (agencySendDoc's prev), keep the first sent_at, move updated_at only if something changed.
      const prevRow = AG_SENT.get(key)?.rows?.[0] || null;
      const doc = agStampDoc(getDoc(prevRow?.doc || null), prevRow?.doc || null);
      if (!doc) { goBack("There's nothing ready to send in this brief yet."); return; }
      const existing = prevRow?.id;
      const had = new Set((prevRow?.lynxr_agency_deliveries || []).filter((d) => !d.revoked_at).map((d) => d.creator_id));
      if (prevRow?.doc && agDocSig(doc) === agDocSig(prevRow.doc) && creatorIds.every((c) => had.has(c))) {
        done("They already have this version.");
        return;
      }
      await agSend(doc, sourceKind, sourceId, creatorIds, existing);
      sent = true;
      await agEnsureSent(sourceKind, sourceId, null, true);
      const brand = (CM_MODE ? CM_CLIENTS : clientsCacheList()).find((c) => c.id === CLIENT_VIEW?.id)?.company || doc.client?.name || "";
      const tagged = await rostTagSent(creatorIds, brand);
      // Files ride on the brief's source, so every file listed now reaches these creators.
      const nFiles = (BF_FILES.get(key)?.rows || []).filter((r) => !bfIsNoteImg(r.path)).length;   // note images ride in their notes
      const tagNote = !tagged.length ? ""
        : tagged.length === 1 ? ` Added ${rostBrandTidy(brand)} to ${tagged[0]}'s brands.`
        : ` Added ${rostBrandTidy(brand)} to ${tagged.length} creators' brands.`;
      done(`Sent to ${cbPlural(creatorIds.length, "creator", "creators")}${nFiles ? ` with ${cbPlural(nFiles, "file", "files")}` : ""}.${tagNote}`);
    } catch (ex) {
      // Past agSend the brief is out: a failed Sent-to refresh or brand tag must not read as "couldn't send".
      if (sent) done(`Sent to ${cbPlural(creatorIds.length, "creator", "creators")}.`);
      else goBack(agSendErrorSentence(ex));
    }
  });

  /* Copy link: the same feedback as a note's Copy (cbNoteCopy). Refused (no clipboard, an old in-app browser): the link
     is selected instead, so it can be copied by hand. */
  document.getElementById("cb-link-copy")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const said = document.getElementById("cb-link-msg");
    let ok = false;
    try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(btn.dataset.url || ""); ok = true; } } catch { /* refused */ }
    clearTimeout(btn._linkT);
    if (ok) {
      btn.textContent = "Copied ✓";
      cbMsg(said, "Copied. Paste it in Discord.", "good");
    } else {
      try { getSelection().selectAllChildren(document.getElementById("cb-link-url")); } catch { /* nothing to select with */ }
      btn.textContent = "Selected";
      cbMsg(said, "Couldn't copy here. The link is selected, so copy it from your keyboard or menu.", "bad", true);
    }
    btn._linkT = setTimeout(() => { btn.textContent = "Copy link"; }, ok ? 1600 : 4000);
  });
  host.querySelectorAll(".cb-unsend").forEach((btn) => {
    armDelete(btn, "Unsend", async () => {
      try {
        await agUnsend(btn.dataset.brief, btn.dataset.creator);
        await agEnsureSent(sourceKind, sourceId, null, true);
        repaint();
      } catch (ex) {
        cbMsg(msgEl(), agSendErrorSentence(ex), "bad", true);
      }
    });
  });
  host.querySelectorAll(".cb-unsend-all").forEach((btn) => {
    armDelete(btn, "Unsend for everyone", async () => {
      try {
        await agUnsendAll(btn.dataset.brief);
        await agEnsureSent(sourceKind, sourceId, null, true);
        repaint();
      } catch (ex) {
        cbMsg(msgEl(), agSendErrorSentence(ex), "bad", true);
      }
    });
  });
}

// ---------- Brief files (plan: ~/.claude/plans/brief-file-attachments.md) ----------
// Logos, fonts and brand guides attached to a brief for the creators it is sent
// to. SQL: supabase/brief_files.sql. A file belongs to the brief's SOURCE — the
// same (sourceKind, sourceId) pair agSend records — not to a sent snapshot, so a
// file attached before the first send, or after it, reaches every creator the
// brief is delivered to without a re-send (unlike the brief's text, which is a
// snapshot). Bytes: the PRIVATE bucket below. List: lynxr_brief_files. Creators
// never touch either from here; they read through my_agency_brief_files() and a
// storage policy, both in the SQL file.
const BF_BUCKET = "lynxr-brief-files";
// Mirrors supabase/brief_files.sql — change both together. The bucket enforces
// the per-file size and the types, a trigger enforces the per-brief caps; these
// copies only make a refusal an instant sentence instead of a failed upload.
// 5 GB a file since videos came in (owner, 2026-11-05: "allow me to add video files as well to the briefs" ... "a number
// that ... would be a non-issue"). 5 GB is the most one standard (non-resumable) upload to Supabase Storage takes,
// counted in decimal bytes so it stays under that ceiling however Supabase counts it. supabase/brief_files_video.sql
// sets the bucket and the row CHECK to the same number; the project's Global file size limit (Dashboard -> Storage ->
// Settings) is 10 GB, above it.
const BF_MAX_FILE = 5e9;
// NO PER-BRIEF CAP (owner, 2026-10-26: "can you change it so that the briefs hold more than just 20 images"
// ... "like it infinite"). Only the per-file size limit stays, enforced by the bucket. The database trigger
// went with it: supabase/brief_files_uncap.sql. Infinity keeps every existing `count + 1 > BF_MAX_COUNT`
// check valid and never true.
const BF_MAX_TOTAL = Infinity;
const BF_MAX_COUNT = Infinity;
// Extension -> the Content-Type sent on upload. Decided HERE from the name and
// never from file.type: browsers disagree about fonts and zips
// ("application/x-zip-compressed", "" for .woff2 on some systems), and the
// bucket's allowed_mime_types would refuse whichever one a browser invented.
const BF_TYPES = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
  svg: "image/svg+xml", pdf: "application/pdf", zip: "application/zip",
  otf: "font/otf", ttf: "font/ttf", woff: "font/woff", woff2: "font/woff2",
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm",
};
/** A brief file that is a video, by its key's extension (the key keeps it: bfSafe cuts from the front) or its type. */
const BF_VIDEO_RE = /\.(mp4|m4v|mov|webm)$/i;
const bfIsVideo = (m) => BF_VIDEO_RE.test(String(m?.path || m?.name || "")) || /^video\//.test(String(m?.mime || ""));
const BF_ACCEPT = Object.keys(BF_TYPES).map((e) => "." + e).join(",");
let BF_FILES = new Map();     // agSentKey(kind, id) -> { rows, error } | undefined = not loaded
const BF_LOADING = new Set(); // keys in flight
const BF_UP = new Map();      // key -> [{ tmp, name, size, pct, file, mime }] uploads in flight; survives repaints
let BF_GUARDED = false;       // bfGuardPage() has run

/** STORAGE ANSWERS AN EXPIRED TOKEN WITH HTTP 400, not 401 — the real status
    is inside the JSON body (storage-api 1.77.5, probed 2026-09-23). So
    sbFetch's refresh-on-401 never fires for a storage call, and the XHR upload
    below has no retry at all. Refresh up front instead, when the access token
    has under two minutes left. Same single-flight SB_REFRESHING as sbFetch. */
async function sbFreshToken() {
  let exp = 0;
  try {
    exp = JSON.parse(atob(String(SB_TOKEN).split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).exp || 0;
  } catch { /* no token, or not a JWT: exp stays 0 */ }
  if (exp * 1000 - Date.now() > 120000) return;
  const rt = sbLoadSession()?.refresh_token;
  if (!rt) return;
  SB_REFRESHING = SB_REFRESHING || sbRefresh(rt).finally(() => { SB_REFRESHING = null; });
  try { await SB_REFRESHING; } catch { /* the request itself will fail and say so */ }
}

/** One object-key segment Supabase Storage accepts and a path cannot escape:
    [A-Za-z0-9_.-] only, never starting or ending with "." or "-", no "..",
    at most 100 characters counted from the END so the extension survives.
    The same alphabet is a CHECK on lynxr_brief_files.path. The file's real
    name is stored separately (lynxr_brief_files.name) — this is only its key. */
function bfSafe(s) {
  const t = String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9_.-]+/g, "-").replace(/\.{2,}/g, ".").replace(/-{2,}/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "");
  return t.slice(-100).replace(/^[-.]+/, "") || "file";
}

function bfSize(n) {
  n = Number(n) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${Math.round(n / 1024)} KB`;
  if (n < 1e9) return `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} MB`;
  return `${+(n / 1e9).toFixed(1)} GB`;           // BF_MAX_FILE (5e9) reads "5 GB"
}

/** A thrown sbFetch / upload error -> a short phrase, used as "<file>: <phrase>".
    Storage errors arrive as HTTP 400 with the real status in the body, so the
    body text is matched, not the status. */
function bfErrorSentence(ex, verb, mime = "") {
  const msg = String(ex?.message || ex || "");
  // The app refuses a file over BF_MAX_FILE or of a type it does not know before it uploads, so a refusal for size,
  // type or count from Supabase means the database has not had brief_files_video.sql yet.
  const setup = "run supabase/brief_files_video.sql in the Supabase SQL editor";
  if (/Bucket not found|NoSuchBucket|PGRST20[25]|does not exist/i.test(msg))
    return "attachments aren't installed yet — run supabase/brief_files.sql in the Supabase SQL editor";
  if (/brief_files_cap/.test(msg)) return `the old limit of 20 files a brief is still on — ${setup}`;
  if (/maximum allowed size|Payload too large|EntityTooLarge|"413"|lynxr_brief_files_size_check/i.test(msg))
    return `Supabase still stops files below ${bfSize(BF_MAX_FILE)} — ${setup}, then raise Storage → Settings → Global file size limit`;
  if (/mime type|InvalidMimeType|invalid_mime_type|"415"/i.test(msg))
    return /^video\//.test(mime) ? `videos aren't switched on in Supabase yet — ${setup}` : "that file type isn't allowed";
  if (/row-level security|Unauthorized|AccessDenied|^40[13]\b|42501/i.test(msg)) return "this account can't change brief files";
  return `couldn't ${verb} — check the connection and try again`;
}

/** Loads (or reloads with force=true) one source's file list — the same
    lazy pattern as agEnsureSent. Errors are kept on the entry and shown in
    the section itself. */
async function bfEnsure(kind, sourceId, onDone, force) {
  const key = agSentKey(kind, sourceId);
  if (!force && (BF_FILES.has(key) || BF_LOADING.has(key))) return;
  if (force && BF_LOADING.has(key)) return;
  BF_LOADING.add(key);
  try {
    const rows = await sbFetch(`/rest/v1/lynxr_brief_files?source_kind=eq.${encodeURIComponent(kind)}`
      + `&source_id=eq.${encodeURIComponent(String(sourceId))}`
      + `&select=id,path,name,size,mime,uploaded_at&order=uploaded_at.asc`);
    BF_FILES.set(key, { rows: Array.isArray(rows) ? rows : [], error: null });
  } catch (ex) {
    BF_FILES.set(key, { rows: [], error: cbError(ex) });
  } finally {
    BF_LOADING.delete(key);
    onDone?.();
  }
}

/** One object into the bucket, with upload progress. XMLHttpRequest, not
    fetch: fetch has no upload progress event. x-upsert false — every path
    carries a fresh random segment, so a clash means something is wrong and
    should fail rather than overwrite. Rejects with `${status} ${body}` like
    sbFetch, so bfErrorSentence reads both the same way. */
function bfPutObject(path, file, mime, onPct) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${SB_URL}/storage/v1/object/${BF_BUCKET}/${path}`);
    xhr.setRequestHeader("apikey", SB_KEY);
    xhr.setRequestHeader("Authorization", `Bearer ${SB_TOKEN || SB_KEY}`);
    xhr.setRequestHeader("Content-Type", mime);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onPct(Math.min(100, Math.round((e.loaded / e.total) * 100))); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300)
      ? resolve()
      : reject(new Error(`${xhr.status} ${String(xhr.responseText || "").slice(0, 160)}`));
    xhr.onerror = () => reject(new Error("0 network"));
    xhr.send(file);
  });
}

/** Validate, then upload one file at a time — a clear order, and never twenty
    25 MB uploads racing each other. Per file: bytes first, then its row, so a
    creator never sees a row whose bytes are missing; a failed row insert
    deletes the bytes it would have pointed at. Every repaint rebuilds #bf-msg,
    so refusals and failures are gathered into one sticky message at the end. */
async function bfUpload(kind, sourceId, files, repaint, { at = null, say: sayHere = null } = {}) {
  /* `at` ({ formatId, beat, sig }): the files were chosen on a beat (bfbWire), so each one is also put on that
     beat (bfPlace) the moment its row exists, and `sayHere` says trouble under that script instead of in the
     files block. Without them, unchanged. */
  const key = agSentKey(kind, sourceId);
  const say = sayHere || ((text, tone, sticky) => cbMsg(document.getElementById("bf-msg"), text, tone, sticky));
  if (!files.length) return;
  const entry = BF_FILES.get(key);
  if (!entry || entry.error) { say("Wait for the file list to load, then try again.", "bad", true); return; }
  const inflight = BF_UP.get(key) || [];
  let count = entry.rows.length + inflight.length;
  let total = entry.rows.reduce((s, r) => s + (Number(r.size) || 0), 0) + inflight.reduce((s, u) => s + u.size, 0);
  const problems = [];
  const queue = [];
  for (const file of files) {
    const dot = file.name.lastIndexOf(".");
    const mime = dot > 0 ? BF_TYPES[file.name.slice(dot + 1).toLowerCase()] : undefined;
    if (!mime) { problems.push(`${file.name}: that file type isn't allowed`); continue; }
    if (!file.size) { problems.push(`${file.name}: the file is empty`); continue; }
    if (file.size > BF_MAX_FILE) { problems.push(`${file.name}: over ${bfSize(BF_MAX_FILE)}`); continue; }
    if (count + 1 > BF_MAX_COUNT) { problems.push(`${file.name}: a brief holds ${BF_MAX_COUNT} files at most`); continue; }
    if (total + file.size > BF_MAX_TOTAL) { problems.push(`${file.name}: this brief's files would pass ${bfSize(BF_MAX_TOTAL)}`); continue; }
    count += 1;
    total += file.size;
    queue.push({ tmp: newId(), name: file.name, size: file.size, pct: 0, file, mime, at });
  }
  if (!queue.length) { say(`Not added — ${problems.join("; ")}.`, "bad", true); return; }
  BF_UP.set(key, [...inflight, ...queue]);
  repaint();
  if (problems.length) say(`Not added — ${problems.join("; ")}.`, "bad", true);
  let added = 0;
  const unplaced = [];                             // names that reached the files but not their beat
  let placeErr = null;
  for (const u of queue) {
    const path = `${kind}/${bfSafe(String(sourceId))}/${bfSafe(newId())}/${bfSafe(u.name)}`;
    try {
      await sbFreshToken();
      await bfPutObject(path, u.file, u.mime, (pct) => {
        u.pct = pct;
        // the files block's row, and the beat's own chip when it was chosen on a beat (bfbRowHtml)
        document.querySelectorAll(`[data-bf-up="${u.tmp}"] .bf-pct`).forEach((el) => { el.textContent = `uploading · ${pct}%`; });
      });
      let made = null;
      try {
        made = await sbFetch("/rest/v1/lynxr_brief_files?select=id", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({ source_kind: kind, source_id: String(sourceId), path,
            name: u.name.slice(0, 200), size: u.size, mime: u.mime }),
        });
      } catch (ex) {
        sbDeleteFile(BF_BUCKET, path).catch(() => {});   // no row will ever point at these bytes
        throw ex;
      }
      added += 1;
      if (u.at) {                                      // chosen on a beat: onto that beat, same step
        const fileId = Array.isArray(made) ? made[0]?.id : null;
        try {
          if (!fileId) throw new Error("0 the new file's id did not come back");
          await bfPlace(kind, sourceId, fileId, u.at.formatId, u.at.beat, u.at.sig);
        } catch (ex) {
          if (cbError(ex) === "missing") { const pl = BF_PLACES.get(key); if (pl) pl.error = "missing"; }
          unplaced.push(u.name);
          placeErr = ex;
        }
      }
    } catch (ex) {
      problems.push(`${u.name}: ${bfErrorSentence(ex, "upload", u.mime)}`);
    }
    BF_UP.set(key, (BF_UP.get(key) || []).filter((x) => x.tmp !== u.tmp));
  }
  await bfEnsure(kind, sourceId, null, true);
  repaint();
  if (at) {          // chosen on a beat: its chip on the beat is the "done", so only trouble is said
    const why = [problems.length ? `Not added — ${problems.join("; ")}.` : "",
      unplaced.length ? `${unplaced.join(", ")} went into the brief's files but not onto this beat. ${bfbErrorSentence(placeErr)}` : ""]
      .filter(Boolean).join(" ");
    if (why) say(why, "bad", true);
    return;
  }
  if (problems.length) {
    say(`${added ? `Added ${cbPlural(added, "file", "files")}. ` : ""}Not added — ${problems.join("; ")}.`, "bad", true);
  } else {
    say(`Added ${cbPlural(added, "file", "files")}.`, "good");
  }
}

/** Row first, then bytes: the creator's list and the storage read policy both
    key on the row, so creators lose the file the moment the row goes. A failed
    byte delete leaves an orphan no list points at (storage cost, reaches no one). */
async function bfRemove(id, path) {
  await sbFetch(`/rest/v1/lynxr_brief_files?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
  await sbFreshToken();
  await sbDeleteFile(BF_BUCKET, path).catch(() => {});
}

/** A file dropped anywhere except the zone would make the browser open it in
    this tab and leave the app. Installed once per page load. */
function bfGuardPage() {
  if (BF_GUARDED) return;
  BF_GUARDED = true;
  const guard = (e) => {
    if (!e.dataTransfer || ![...(e.dataTransfer.types || [])].includes("Files")) return;
    if (e.target instanceof Element && e.target.closest(".bf-drop, .cb-bnote-field")) return;   // + a note's image drop
    e.preventDefault();
    if (e.type === "dragover") e.dataTransfer.dropEffect = "none";
  };
  window.addEventListener("dragover", guard);
  window.addEventListener("drop", guard);
}

/** "Files for creators" on a brief page — a .cb-block island like "Campaign
    requirements", and like it "shown to creators". Every staff-typed string is
    escaped all the same. Rows in flight come from BF_UP, so a repaint
    mid-upload (the campaign poll, a send) keeps them and their percentage.
    { inSend: true } draws the SAME block inside the open Send panel
    (cbSendPanelHtml; owner, 2026-09-24: "make sure the agency side can add the
    files when the briefs are sent"): no island of its own — it sits in one —
    a heading in the panel's h3 voice, and a note about sending. Its ids are
    fixed (#bf-h, #bf-drop, #bf-input, #bf-msg), so only ONE copy may be on a
    page: the two viewers skip theirs while cbSendShowsFiles() is true. */
function bfSectionHtml(kind, sourceId, { inSend = false } = {}) {
  const key = agSentKey(kind, sourceId);
  const entry = BF_FILES.get(key);
  const head = (extra = "") => inSend
    ? `<div class="cb-block-head"><h3 id="bf-h">Files that go with it</h3>${extra}</div>`
    : `<div class="cb-block-head"><span class="cb-block-title" id="bf-h">Files for creators</span>
      <span class="lbl">shown to creators</span>${extra}</div>`;
  const wrap = (inner) => inSend
    ? `<div class="bf-section bf-in-send" data-bf-key="${escapeHtml(key)}" role="group" aria-labelledby="bf-h">${inner}</div>`
    : `<section class="cb-block bf-section" data-bf-key="${escapeHtml(key)}" aria-labelledby="bf-h">${inner}</section>`;
  if (!entry || entry.error) {
    const text = !entry ? "Loading files…"
      : entry.error === "missing"
        ? "File attachments aren't installed yet — run <code>supabase/brief_files.sql</code> in the Supabase SQL editor."
        : "Couldn't load this brief's files.";
    return wrap(`${head()}
      <p class="note">${text}</p>
      ${entry && entry.error !== "missing" ? `<button type="button" class="ghost cb-small" id="bf-retry">Try again</button>` : ""}`);
  }
  const ups = BF_UP.get(key) || [];
  const total = entry.rows.reduce((s, r) => s + (Number(r.size) || 0), 0);
  const fmts = bfbFormats(kind, sourceId);
  const rows = entry.rows.map((r) => {
    const where = kind === "campaign" && bfIsNoteImg(r.path) ? cbNoteImgWhere(sourceId, r.id) : bfbWhere(kind, sourceId, r.id, fmts);
    return `<li class="bf-row">
        <span class="bf-main"><span class="bf-name" title="${escapeHtml(r.name)}">${escapeHtml(r.name)}</span>${where
          ? `<span class="lbl bf-at" title="${escapeHtml(where)}">${escapeHtml(where)}</span>` : ""}</span>
        <span class="lbl bf-size">${escapeHtml(bfSize(r.size))}</span>
        <button type="button" class="ghost danger cb-small bf-remove" data-id="${escapeHtml(r.id)}"
          data-path="${escapeHtml(r.path)}" data-name="${escapeHtml(r.name)}">Remove</button>
      </li>`;
  }).join("") + ups.map((u) => `<li class="bf-row bf-busy" data-bf-up="${escapeHtml(u.tmp)}">
        <span class="bf-name">${escapeHtml(u.name)}</span>
        <span class="lbl bf-pct">uploading · ${u.pct}%</span>
      </li>`).join("");
  return wrap(`
    ${head(`<span class="lbl bf-total">${cbPlural(entry.rows.length, "file", "files")} · ${bfSize(total)}</span>`)}
    <label class="bf-drop" id="bf-drop">
      <input type="file" id="bf-input" class="sr-only" multiple accept="${BF_ACCEPT}">
      <span class="bf-drop-main">Drop logos, fonts, brand files or videos here, or <span class="bf-drop-pick">choose files</span></span>
      <span class="lbl">PNG, JPG, WebP, GIF, SVG, PDF, ZIP, OTF, TTF, WOFF, MP4, MOV, WebM · up to ${bfSize(BF_MAX_FILE)} each</span>
    </label>
    ${rows ? `<ul class="bf-list">${rows}</ul>` : ""}
    ${bfbNoteHtml(kind, sourceId)}
    <p class="note">${inSend
      ? "Everyone you send this to can download these from the brief. Adding or removing a file later reaches them too — no need to send again."
      : "Everyone this brief is sent to can download these. Adding or removing a file here reaches them straight away — no need to send again."}</p>
    <p class="bp-msg cb-msg" id="bf-msg" role="status" aria-live="polite"></p>`);
}

/** Redraws THIS brief's files block and nothing else. Every file action — the list arriving, an
    upload starting or finishing, a remove, a retry — used to repaint the whole brief viewer, and a
    viewer repaint rebuilds every editor from its SAVED value: an open requirements field, the
    rename box, a format's edit form and a legacy script line all lost what had been typed
    (owner, 2026-09-25: "When I add a file into briefs, all the edits I make on the previous parts
    get erased"). The campaign poll never repaints over an open editor (cbEditorBusy); the files
    block now never repaints anything but itself. The block is found by its data-bf-key, so a
    finish that lands after the page has moved on (another brief, a viewer repaint mid-upload)
    redraws whichever copy is showing, or does nothing. Only the file list feeds the block, and the
    one reader outside it (the "Sent to … with N files" line) reads BF_FILES at send time. */
function bfRepaint(kind, sourceId) {
  bfbPaint(kind, sourceId);                     // the rows under the beats read the same two lists
  const key = agSentKey(kind, sourceId);
  const cur = [...document.querySelectorAll(".bf-section")].find((el) => el.dataset.bfKey === key);
  if (!cur) return;
  const hadFocus = cur.contains(document.activeElement);
  const tpl = document.createElement("template");
  tpl.innerHTML = bfSectionHtml(kind, sourceId, { inSend: cur.classList.contains("bf-in-send") }).trim();
  const next = tpl.content.firstElementChild;
  if (!next) return;
  cur.replaceWith(next);
  bfWire(next, kind, sourceId);
  // Focus was on the file input or a Remove button that no longer exists: keep it in the block.
  if (hadFocus) next.querySelector("#bf-input, #bf-retry")?.focus({ preventScroll: true });
}

/** Starts the list load on first paint and wires the block the viewer just drew (standalone or
    inside the open Send panel — whichever cbSendShowsFiles picked). */
function bfBind(host, kind, sourceId) {
  bfGuardPage();
  const key = agSentKey(kind, sourceId);
  const sec = [...host.querySelectorAll(".bf-section")].find((el) => el.dataset.bfKey === key);
  if (sec) bfWire(sec, kind, sourceId);
  bfbPaint(kind, sourceId, host);                                   // beat rows from what is cached
  bfEnsure(kind, sourceId, () => bfFilesArrived(kind, sourceId));   // first load: the list, then the placements
  bfPlacesEnsure(kind, sourceId, () => bfRepaint(kind, sourceId));  // the list was cached already
}

/** The block's own listeners, scoped to one drawn copy of it. */
function bfWire(sec, kind, sourceId) {
  const key = agSentKey(kind, sourceId);
  const say = (text, tone, sticky) => cbMsg(document.getElementById("bf-msg"), text, tone, sticky);
  const repaint = () => bfRepaint(kind, sourceId);
  const input = sec.querySelector("#bf-input");
  input?.addEventListener("change", () => {
    const files = [...input.files];
    input.value = "";
    bfUpload(kind, sourceId, files, repaint);
  });
  const drop = sec.querySelector("#bf-drop");
  drop?.addEventListener("dragover", (e) => {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    drop.classList.add("over");
  });
  drop?.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop?.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    bfUpload(kind, sourceId, [...(e.dataTransfer?.files || [])], repaint);
  });
  sec.querySelector("#bf-retry")?.addEventListener("click", () => {
    BF_FILES.delete(key);
    BF_PLACES.delete(key);
    repaint();                                   // "Loading files…"
    bfEnsure(kind, sourceId, () => bfFilesArrived(kind, sourceId));
  });
  sec.querySelector("#bf-places-retry")?.addEventListener("click", (e) => {
    e.currentTarget.disabled = true;
    BF_PLACES.delete(key);
    bfPlacesEnsure(kind, sourceId, repaint);
  });
  sec.querySelectorAll(".bf-remove").forEach((btn) => {
    armDelete(btn, "Remove", async () => {
      btn.disabled = true;
      try {
        await bfRemove(btn.dataset.id, btn.dataset.path);
        const pl = BF_PLACES.get(key);           // the database dropped its placements with it (cascade)
        if (pl) pl.rows = pl.rows.filter((p) => p.file_id !== btn.dataset.id);
        await bfEnsure(kind, sourceId, null, true);
        repaint();
        say("Removed.", "good");
      } catch (ex) {
        btn.disabled = false;
        say(`${btn.dataset.name}: ${bfErrorSentence(ex, "remove")}.`, "bad", true);
      }
    });
  });
}

// ---------- Files on beats (plan: ~/.claude/plans/brief-files-at-beats.md) ----------
// Staff put one of a brief's files on a beat of one of its formats ("the logo goes on the opening
// beat"), and every creator the brief reaches sees that file on that beat, with a download.
// SQL: supabase/brief_file_beats.sql. One placement = one row of lynxr_brief_file_beats:
//   file_id    the file. It goes when the file goes: the foreign key cascades.
//   format_id  the id the SENT DOC gives that format (agencySendDoc: the campaign format's uuid;
//              briefSendDoc: the legacy item's video URL, else its index).
//   beat       the beat's 0-based index when it was placed.
//   sigs       up to BF_MAX_SIGS fingerprints of that beat's words (bfBeatSig).
// LIVE, like the files: no re-send. An index shifts when a beat is added, deleted or regenerated, so a
// placement lands on the beat whose words still match, nearest its index (bfResolve). When no beat
// matches (the beat was reworded, deleted, or the format regenerated), staff see the file flagged
// "beat changed" on the beat at its old index, with Keep here, and creators see it only in their
// files list, never on a beat it may not belong to. "Restore previous version" brings the words back,
// and the placement with them. bfBeatSig / bfResolve are copied in creator.js as lynxBeatSig /
// lynxResolveBeat: change them together.
// NEVER REPAINTS A VIEWER. A placement action redraws the rows under the beats (bfbPaint) and the
// files block (bfRepaint) and nothing else, so an open editor keeps its typed text and an open Send
// panel keeps its ticks (owner, 2026-09-25).
let BF_PLACES = new Map();           // agSentKey(kind, id) -> { rows, error } | undefined = not loaded
const BF_PLACES_LOADING = new Set(); // keys in flight
const BF_MAX_SIGS = 4;               // mirrors the CHECK in supabase/brief_file_beats.sql

/** A beat's fingerprint: FNV-1a over its say / do / show, ignoring case and runs of whitespace. The
    time is left out: retiming a beat does not make it another beat. 8 hex characters. creator.js has
    the same function as lynxBeatSig and the two must agree: { say: "Line 1", do: "A move" } is
    "0d4743b8" in both. */
function bfBeatSig(b) {
  const n = (v) => String(v ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  const s = `${n(b?.say)}\n${n(b?.do)}\n${n(b?.show)}`;
  let h = 0x811c9dc5;
  for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

/** Where placement p lands among beats whose fingerprints are `sigs`: its own index while that beat
    still reads the same, else the nearest beat that does, else -1. Same as lynxResolveBeat. */
function bfResolve(p, sigs) {
  const want = new Set(Array.isArray(p.sigs) ? p.sigs : []);
  const at = Math.max(0, Number(p.beat) || 0);
  if (at < sigs.length && want.has(sigs[at])) return at;
  let best = -1;
  for (let j = 0; j < sigs.length; j++) {
    if (want.has(sigs[j]) && (best < 0 || Math.abs(j - at) < Math.abs(best - at))) best = j;
  }
  return best;
}

/** Where the agency side DRAWS a placement: the beat it resolves to, or (flagged stale) the beat at
    its old index, the last beat when there are fewer now. null when the format has no beats. */
function bfbShown(p, sigs) {
  if (!sigs.length) return null;
  const j = bfResolve(p, sigs);
  return j >= 0 ? { at: j, stale: false }
    : { at: Math.min(Math.max(0, Number(p.beat) || 0), sigs.length - 1), stale: true };
}

/** The formats of one brief as staff see them NOW, in on-screen order: [{ id, n, word, beats }].
    id is the sent doc's format id, n the card's number, word what the agency calls one ("format" on
    a campaign, "script" on a legacy brief), beats [{ say, do, show }], or null while the format has
    no script to put a file on. */
function bfbFormats(kind, sourceId) {
  if (kind === "campaign") {
    const rec = CB_CACHE.get(sourceId);
    if (!rec || !Array.isArray(rec.formats)) return [];
    return cbSorted(rec).map((f, i) => ({
      id: f.id, n: i + 1, word: "format",
      beats: f.script || f.edited ? (cbView(f).beats || []) : null,
    }));
  }
  for (const c of loadClients()) {
    const rec = (c.briefs || []).find((b) => b.id === sourceId);
    if (!rec) continue;
    const ctx = rec.ctx || {};
    return (rec.items || []).map((row, i) => ({
      id: row.url || String(i), n: i + 1, word: "script", beats: agDocBeats(agScriptFor(row, ctx, i)),
    }));
  }
  return [];
}

/** Loads (force: reloads) where this brief's files sit. The query is by file id, so it needs the file
    list first: bfBind calls it for a list that was cached, bfFilesArrived for one that just loaded.
    No files: nothing to ask, and nothing to draw. */
async function bfPlacesEnsure(kind, sourceId, onDone, force) {
  const key = agSentKey(kind, sourceId);
  const files = BF_FILES.get(key);
  if (!files || files.error) return;
  if (BF_PLACES_LOADING.has(key) || (!force && BF_PLACES.has(key))) return;
  const ids = files.rows.map((r) => r.id).filter(Boolean);
  if (!ids.length) { BF_PLACES.set(key, { rows: [], error: null }); onDone?.(); return; }
  BF_PLACES_LOADING.add(key);
  try {
    const rows = await sbFetch(`/rest/v1/lynxr_brief_file_beats?file_id=in.(${ids.map(encodeURIComponent).join(",")})`
      + `&select=id,file_id,format_id,beat,sigs&order=placed_at.asc`);
    BF_PLACES.set(key, { rows: Array.isArray(rows) ? rows : [], error: null });
  } catch (ex) {
    BF_PLACES.set(key, { rows: [], error: cbError(ex) });
  } finally {
    BF_PLACES_LOADING.delete(key);
    onDone?.();
  }
}

/** The file list just arrived (first load, or Try again): draw it, then load where the files sit. */
function bfFilesArrived(kind, sourceId) {
  bfRepaint(kind, sourceId);
  bfPlacesEnsure(kind, sourceId, () => bfRepaint(kind, sourceId));
}

/** Put a file on a beat. The new row is added to BF_PLACES. Two rows for the same file and beat are
    harmless (bfbPaint draws one chip), so there is no unique key to trip over when a placement's
    stored index has drifted from the beat it is drawn on. */
async function bfPlace(kind, sourceId, fileId, formatId, beat, sig) {
  const rows = await sbFetch("/rest/v1/lynxr_brief_file_beats?select=id,file_id,format_id,beat,sigs", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ file_id: fileId, format_id: String(formatId), beat, sigs: [sig] }),
  });
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) throw new Error("0 nothing was placed");
  BF_PLACES.get(agSentKey(kind, sourceId))?.rows.push(row);
}

/** Take a file off a beat. The file itself stays in the brief. */
async function bfUnplace(kind, sourceId, id) {
  await sbFetch(`/rest/v1/lynxr_brief_file_beats?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
  const pl = BF_PLACES.get(agSentKey(kind, sourceId));
  if (pl) pl.rows = pl.rows.filter((r) => r.id !== id);
}

/** Keep here: a flagged placement now means beat `beat` as it reads today. Its older fingerprints are
    kept (the newest BF_MAX_SIGS), so a creator whose copy still has the older words keeps seeing the
    file on the right beat until staff send it again. */
async function bfKeep(row, beat, sig) {
  const sigs = [...(row.sigs || []).filter((s) => s !== sig), sig].slice(-BF_MAX_SIGS);
  const rows = await sbFetch(`/rest/v1/lynxr_brief_file_beats?id=eq.${encodeURIComponent(row.id)}`
    + `&select=id,file_id,format_id,beat,sigs`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ beat, sigs }),
  });
  if (!Array.isArray(rows) || !rows.length) throw new Error("0 no placement was updated");
  Object.assign(row, rows[0]);
}

// ---- Files on beats: what staff see — the row under each beat, and the files block's lines ----

/** A failed placement action, in a few words: it shows under the script's beats. */
function bfbErrorSentence(ex) {
  const kind = cbError(ex);
  if (kind === "missing") return "Putting files on beats isn't installed yet.";
  if (kind === "denied") return "This account can't change where files go.";
  return "Couldn't save that — check the connection and try again.";
}

/** One line under a script's beats for a failed file action; "" removes it. Its own element, so it
    never overwrites the line editor's message (agLineMsg). */
function bfbMsg(li, text) {
  const list = li?.closest("ol.bp-beats");
  if (!list) return;
  let m = list.nextElementSibling?.classList.contains("bfb-msg") ? list.nextElementSibling : null;
  if (!text) { m?.remove(); return; }
  if (!m) {
    m = document.createElement("p");
    m.className = "bp-msg bfb-msg show bad";
    m.setAttribute("role", "status");
    list.after(m);
  }
  m.textContent = text;
}

/** One file's row in the files block, second line: "on format 1 · beat 1, format 2 · beat 4 (beat
    changed)". "" when it is on no beat. A placement on a format that was deleted is not listed. */
function bfbWhere(kind, sourceId, fileId, formats) {
  const pl = BF_PLACES.get(agSentKey(kind, sourceId));
  if (!pl || pl.error) return "";
  const byId = new Map(formats.map((f) => [f.id, f]));
  const spots = new Map();                        // "n:at" -> { n, word, at, stale }: one per beat, a match beats a flag
  for (const p of pl.rows) {
    if (p.file_id !== fileId) continue;
    const f = byId.get(p.format_id);
    if (!f) continue;
    const s = bfbShown(p, (f.beats || []).map(bfBeatSig))
      || { at: Math.max(0, Number(p.beat) || 0), stale: true };
    const had = spots.get(`${f.n}:${s.at}`);
    if (!had || (had.stale && !s.stale)) spots.set(`${f.n}:${s.at}`, { n: f.n, word: f.word, at: s.at, stale: s.stale });
  }
  const out = [...spots.values()].sort((a, b) => a.n - b.n || a.at - b.at);
  return out.length
    ? `on ${out.map((o) => `${o.word} ${o.n} · beat ${o.at + 1}${o.stale ? " (beat changed)" : ""}`).join(", ")}` : "";
}

/** The files block's line about beats: not installed, couldn't load, or how to use it. Only once the
    brief has a file, since there is nothing to place before that. */
function bfbNoteHtml(kind, sourceId) {
  const key = agSentKey(kind, sourceId);
  const files = BF_FILES.get(key);
  const pl = BF_PLACES.get(key);
  if (!files || files.error || !files.rows.length || !pl) return "";
  if (pl.error === "missing") {
    return `<p class="note bf-beats-note">Putting files on beats needs one more update — run <code>supabase/brief_file_beats.sql</code> in the Supabase SQL editor.</p>`;
  }
  if (pl.error) {
    return `<p class="note bf-beats-note">Couldn't load which beats these files are on.</p>
      <button type="button" class="ghost cb-small" id="bf-places-retry">Try again</button>`;
  }
  return `<p class="note bf-beats-note">To show creators a file at one moment of the video, press + Add file under that beat in the script.</p>`;
}

/** The row under one beat: a chip per file on it (a flagged one says "beat changed" and offers Keep
    here), a chip per file still uploading onto this beat (`ups`, from BF_UP), then "+ Add file". With
    files of the brief that are not on this beat yet it opens IN PLACE — no popover to position — into a
    button per file and, last, "Upload a new file"; with none it is itself the upload (a label round a
    hidden file input, so one press opens the picker). Either upload lands in the brief's files AND on
    this beat (bfbWire → bfUpload with `at`). */
function bfbRowHtml(i, entries, files, ups = []) {
  const on = new Set(entries.map((e) => e.file.id));
  const chips = entries.map(({ p, file, stale }) => `<span class="bfb-chip${stale ? " bfb-stale" : ""}">
      <span class="bfb-name" title="${escapeHtml(file.name)}">${escapeHtml(file.name)}</span>
      ${stale ? `<span class="bfb-why">beat changed</span>
      <button type="button" class="bfb-keep" data-pid="${escapeHtml(p.id)}"
        aria-label="Keep ${escapeHtml(file.name)} on beat ${i + 1}">Keep here</button>` : ""}
      <button type="button" class="bfb-x" data-pid="${escapeHtml(p.id)}"
        aria-label="Take ${escapeHtml(file.name)} off beat ${i + 1}" title="Take off this beat">${CB_X_SVG}</button>
    </span>`).join("");
  const busy = ups.map((u) => `<span class="bfb-chip bfb-busy" data-bf-up="${escapeHtml(u.tmp)}">
      <span class="bfb-name" title="${escapeHtml(u.name)}">${escapeHtml(u.name)}</span>
      <span class="bf-pct">uploading · ${u.pct}%</span>
    </span>`).join("");
  const input = `<input type="file" class="sr-only" multiple accept="${BF_ACCEPT}">`;
  const left = files.filter((f) => !on.has(f.id) && !bfIsNoteImg(f.path));   // a note's image lives in its note
  const add = left.length ? `<details class="bfb-add">
      <summary class="bfb-sum"><span aria-hidden="true">+</span> Add file<span class="sr-only"> to beat ${i + 1}</span></summary>
      <div class="bfb-menu" role="group" aria-label="Files you can put on beat ${i + 1}">${left.map((f) =>
        `<button type="button" class="bfb-pick" data-file="${escapeHtml(f.id)}" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</button>`).join("")}
        <label class="bfb-pick bfb-up">Upload a new file<span class="sr-only"> to beat ${i + 1}</span>${input}</label></div>
    </details>`
    : `<label class="bfb-up bfb-up-solo"><span aria-hidden="true">+</span> Add file<span class="sr-only"> to beat ${i + 1} (upload)</span>${input}</label>`;
  return `<div class="bfb" data-bfb-beat="${i}">${chips}${busy}${add}</div>`;
}

/** Puts focus back into a beat's rebuilt row: its + Add file, else its last button. */
function bfbFocus(scope, beat) {
  const row = [...scope.querySelectorAll("li.bp-beat > .bfb")].find((r) => Number(r.dataset.bfbBeat) === beat);
  const el = row?.querySelector(".bfb-sum, .bfb-up-solo > input") || [...(row?.querySelectorAll("button") || [])].pop();
  el?.focus({ preventScroll: true });
}

/** Draws the file row under every beat of this brief that is on screen (only those under `root` when
    given), replacing the rows drawn before. Nothing else in a card is touched: a line being typed,
    the pencil form, a playing clip. Draws nothing until the file list and the placements have both
    loaded, or while placements are not installed (the files block says
    so). Beats are found by their editable lines' data-beat, which is the index into the beats. */
function bfbPaint(kind, sourceId, root = document) {
  if ((kind === "campaign" ? CAMPAIGN_VIEW : BRIEF_VIEW)?.id !== sourceId) return;
  const key = agSentKey(kind, sourceId);
  const files = BF_FILES.get(key);
  const pl = BF_PLACES.get(key);
  const ready = !!files && !files.error && !!pl && !pl.error;   // no files yet: + Add file still uploads
  const formats = bfbFormats(kind, sourceId);
  const scopes = [];
  if (kind === "campaign") {
    const cards = root.matches?.(".cb-format[data-fid]") ? [root] : [...root.querySelectorAll(".cb-format[data-fid]")];
    for (const card of cards) {
      const info = card.querySelector(".cb-info");
      if (info) scopes.push([formats.find((f) => f.id === card.dataset.fid) || null, info]);
    }
  } else {
    const list = root.matches?.(".vscript") ? [root] : [...root.querySelectorAll(".fmt-card[data-idx] .vscript")];
    for (const vs of list) scopes.push([formats[Number(vs.closest(".fmt-card[data-idx]")?.dataset.idx)] || null, vs]);
  }
  const a = document.activeElement;
  for (const [fmt, scope] of scopes) {
    let back = null;                              // the beat whose row held focus
    scope.querySelectorAll("li.bp-beat > .bfb").forEach((row) => {
      if (a && row.contains(a)) back = Number(row.dataset.bfbBeat);
      row.remove();
    });
    if (!ready || !fmt || !fmt.beats || !fmt.beats.length) continue;
    const sigs = fmt.beats.map(bfBeatSig);
    const fileById = new Map(files.rows.map((r) => [r.id, r]));
    const ups = (BF_UP.get(key) || []).filter((u) => u.at && String(u.at.formatId) === String(fmt.id));   // chosen on one of its beats
    const at = new Map();                         // beat index -> [{ p, file, stale }]
    for (const p of pl.rows) {
      if (p.format_id !== fmt.id || !fileById.has(p.file_id)) continue;
      const s = bfbShown(p, sigs);
      if (!s) continue;
      const list = at.get(s.at) || [];
      const entry = { p, file: fileById.get(p.file_id), stale: s.stale };
      const dup = list.findIndex((e) => e.file.id === p.file_id);
      if (dup < 0) list.push(entry);
      else if (list[dup].stale && !s.stale) list[dup] = entry;   // one chip a file: the matching one wins
      at.set(s.at, list);
    }
    scope.querySelectorAll("li.bp-beat").forEach((li) => {
      const i = Number(li.querySelector('[data-edit="beat"][data-beat]')?.dataset.beat);
      if (!Number.isInteger(i) || i < 0 || i >= sigs.length) return;
      li.insertAdjacentHTML("beforeend", bfbRowHtml(i, at.get(i) || [], files.rows, ups.filter((u) => u.at.beat === i)));
      bfbWire(li.lastElementChild, kind, sourceId, fmt.id, i, sigs[i]);
    });
    if (back != null) bfbFocus(scope, back);
  }
}

/** One beat row's controls. Each action writes, then redraws the beat rows and the files block
    (bfRepaint), and puts focus back in this beat's row. A failure is said under the script. */
function bfbWire(row, kind, sourceId, formatId, i, sig) {
  const li = row.closest("li.bp-beat");
  const scope = li.closest(".cb-info, .vscript") || document;
  const key = agSentKey(kind, sourceId);
  const act = async (write) => {
    row.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    bfbMsg(li, "");
    let err = null;
    try { await write(); } catch (ex) { err = ex; }
    if (err && cbError(err) === "missing") {
      const pl = BF_PLACES.get(key);
      if (pl) pl.error = "missing";               // the files block now says what to run
    }
    bfRepaint(kind, sourceId);
    if (err) bfbMsg(li, bfbErrorSentence(err));
    bfbFocus(scope, i);
  };
  const add = row.querySelector(".bfb-add");
  add?.addEventListener("toggle", () => {
    if (add.open) document.querySelectorAll("details.bfb-add[open]").forEach((d) => { if (d !== add) d.open = false; });
  });
  add?.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !add.open) return;
    e.preventDefault();
    e.stopPropagation();
    add.open = false;
    add.querySelector(".bfb-sum")?.focus();
  });
  row.querySelectorAll(".bfb-pick").forEach((btn) => btn.addEventListener("click", () =>
    act(() => bfPlace(kind, sourceId, btn.dataset.file, formatId, i, sig))));
  row.querySelectorAll(".bfb-x").forEach((btn) => btn.addEventListener("click", () =>
    act(() => bfUnplace(kind, sourceId, btn.dataset.pid))));
  row.querySelectorAll(".bfb-keep").forEach((btn) => btn.addEventListener("click", () => act(async () => {
    const p = BF_PLACES.get(key)?.rows.find((r) => r.id === btn.dataset.pid);
    if (p) await bfKeep(p, i, sig);
  })));
  /* UPLOAD FROM THE BEAT (owner, 2026-10-11: "I could upload files ... specific to that section of the script"):
     into the brief's files AND onto this beat in one step (bfUpload with `at`). It shows as a chip with its
     percentage on this beat while it goes; only trouble is said, under the script. */
  row.querySelectorAll(".bfb-up input[type=file]").forEach((inp) => inp.addEventListener("change", () => {
    const picked = [...inp.files];
    inp.value = "";
    if (!picked.length) return;
    bfbMsg(li, "");
    bfUpload(kind, sourceId, picked, () => bfRepaint(kind, sourceId),
      { at: { formatId, beat: i, sig }, say: (text) => bfbMsg(li, text) });
  }));
}

// ---------- Notes on beats (owner, 2026-10-11; plan ~/.claude/plans/agency-beat-notes.md) ----------
// "Whenever I edit the briefs can you make notes for each of the beats so that I could copy, or I could upload
// files or write down something that is specific to that section of the script?" A note is free text staff write
// on one beat in the format editor: a prompt to paste, a caption, a link. Creators get it under that beat with a
// Copy button (creator.js lynxBeatNoteHtml), and the PDF prints it under the beat.
// STORED IN lynxr_campaign_formats.beat_notes (supabase/beat_notes.sql), NOT inside `edited`: every regenerate moves
// `edited` into script_prev (pipeline/process_campaigns.py, finalize "done"), which is how the agency's own needs
// used to vanish (supabase/campaign_mode_needs.sql). Nothing but this page writes the column. One entry per note,
// keys in jsonb's own order so a round trip compares equal:
//   { beat: 0-based index when written, orig: that beat's "8-12s" or "", sigs: up to BF_MAX_SIGS bfBeatSig
//     fingerprints of its words (newest last), text }
// WHERE A NOTE IS DRAWN (cbNotesView): the beat whose words it was written on (bfResolve: its own index, else the
// nearest beat that reads the same); else, FLAGGED, the beat that recreates the same moment of the original (most
// overlap of `orig`); else, flagged, the beat at its old index (the last beat when there are fewer). A regenerate,
// a revert or a restore never drops a note: at worst it is flagged "beat changed" on its best guess, and Keep here
// (or saving the editor) settles it. Creators and the PDF get each note on the beat it is drawn on, flagged or not:
// what staff see is what goes out. A note goes with its beat when that beat is removed.
// NO LENGTH LIMIT on a note (owner, 2026-11-05: "lift both"). It was 4,000 characters; the only ceiling left is the
// database's backstop, 10 MB of notes a format (supabase/brief_limits.sql), about 2,500 notes of 4,000 characters.
const CB_NOTE_MAX = Infinity;
const CB_NOTE_FOLD = 280;   // a longer note, or one over 5 lines, shows its first lines and Show all (= LYNX_NOTE_FOLD)

/** Where each stored note is drawn now: an array as long as the format's beats, each entry null or
    { text, imgs, sigs, flagged, ks }. ks are the indices into f.beat_notes drawn there; two notes that land on one beat
    show as one, a blank line between. */
function cbNotesView(f) {
  const beats = cbView(f).beats || [];
  const out = beats.map(() => null);
  const notes = Array.isArray(f?.beat_notes) ? f.beat_notes : [];
  if (!beats.length || !notes.length) return out;
  const sigs = beats.map(bfBeatSig);
  notes.forEach((n, k) => {
    const text = typeof n?.text === "string" ? n.text.trim() : "";
    // IMAGES (plan agency-note-images-and-scratch-formats): a note may be words, images or both.
    const imgs = (Array.isArray(n?.imgs) ? n.imgs : []).filter((m) => m && m.id && typeof m.path === "string");
    if (!text && !imgs.length) return;
    let at = bfResolve(n, sigs);
    const flagged = at < 0;
    if (flagged) at = cbNoteByOrig(n, beats);
    if (at < 0) at = Math.min(Math.max(0, Number(n.beat) || 0), beats.length - 1);
    const had = Array.isArray(n.sigs) ? n.sigs : [];
    const cur = out[at];
    if (!cur) { out[at] = { text, imgs: [...imgs], sigs: [...had], flagged, ks: [k] }; return; }
    cur.text = cur.text && text ? cur.text + "\n\n" + text : cur.text || text;
    for (const m of imgs) if (!cur.imgs.some((x) => x.id === m.id)) cur.imgs.push(m);
    cur.flagged = cur.flagged || flagged;
    cur.ks.push(k);
    cur.sigs = [...new Set([...cur.sigs, ...had])].slice(-BF_MAX_SIGS);
  });
  return out;
}

/** The beat that recreates the same moment of the original as note n's beat did: the most overlap between the
    note's `orig` and a beat's, nearest its old index on a tie. -1 when either side has no readable `orig`. */
function cbNoteByOrig(n, beats) {
  const o = cbOrigParse(n?.orig);
  if (!o) return -1;
  const at = Math.max(0, Number(n?.beat) || 0);
  let best = -1, most = 0;
  beats.forEach((b, j) => {
    const p = cbOrigParse(b?.orig);
    if (!p) return;
    const ov = Math.min(o.e, p.e) - Math.max(o.s, p.s);
    if (ov <= 0) return;
    if (ov > most + 1e-6 || (Math.abs(ov - most) <= 1e-6 && Math.abs(j - at) < Math.abs(best - at))) { best = j; most = ov; }
  });
  return best;
}

/** A sent format's beats, shaped by `shape`, with each drawn note on its beat as `note`. Only a beat that has a note
    gains the key, so a doc with no notes is exactly what it was and agDocSig never calls an old snapshot edited. */
function cbBeatsWithNotes(f, shape) {
  const notes = cbNotesView(f);
  return (cbView(f).beats || []).map((b, i) => {
    const n = notes[i];
    if (!n) return shape(b);
    // `note` only with words, `note_images` only with images whose file is still in the brief: a beat with neither
    // gains no key, so every snapshot already sent reads exactly as before.
    const imgs = cbNoteImgsLive(f.campaign_id, n.imgs).map((m) => ({ path: m.path, name: m.name || "image" }));
    if (!n.text && !imgs.length) return shape(b);
    return { ...shape(b), ...(n.text ? { note: n.text } : {}), ...(imgs.length ? { note_images: imgs } : {}) };
  });
}

/** Save refuses a note it cannot keep: one on a beat with nothing to say, do or show (cbReadEditor drops that beat,
    and the note would go with it), or one over CB_NOTE_MAX. { el, text } or null. */
function cbEditorNoteProblem(form, { uploading = true } = {}) {
  const fields = [...form.querySelectorAll(".cb-beat-field")];
  for (let k = 0; k < fields.length; k++) {
    const fs = fields[k];
    const el = fs.querySelector('[data-bt="note"]');
    const note = (el?.value || "").trim();
    if (uploading && (fs._noteBusy || []).length) {
      return { el, text: `Beat ${k + 1}: an image is still uploading. Wait for it to finish, then press Done.` };
    }
    if (!note && !cbNoteImgsOf(fs).length) continue;
    const g = (x) => (fs.querySelector(`[data-bt="${x}"]`)?.value || "").trim();
    if (!g("say") && !g("do") && !g("show")) {
      return { el, text: `Beat ${k + 1}: a note needs something to say, do or show on the same beat. Add a line there, or move the note to another beat.` };
    }
    if (note.length > CB_NOTE_MAX) {
      return { el, text: `Beat ${k + 1}: the note is ${note.length.toLocaleString("en-US")} characters. A note holds ${CB_NOTE_MAX.toLocaleString("en-US")} at most.` };
    }
  }
  return null;
}

/** The open editor's notes, as beat_notes. Beats are counted exactly as cbReadEditor keeps them (one with no say, do
    or show is dropped and not counted), so `beat` is the index being saved. A note keeps the fingerprints it had (its
    fieldset's data-sigs) and gains its beat's words as they are saved now. */
function cbNotesFromEditor(form) {
  const out = [];
  let k = 0;
  for (const fs of form.querySelectorAll(".cb-beat-field")) {
    const g = (x) => (fs.querySelector(`[data-bt="${x}"]`)?.value || "").trim();
    const words = { say: g("say"), do: g("do"), show: g("show") };
    if (!words.say && !words.do && !words.show) continue;
    const text = g("note");
    // Only images with a row (cbNoteImgsCommit ran first); `imgs` only when there are some, so a words-only note
    // keeps exactly the shape it had.
    const imgs = cbNoteImgsOf(fs).filter((m) => m.id).map((m) => ({ id: m.id, path: m.path, name: m.name || "image" }));
    if (text || imgs.length) {
      let had = [];
      try { had = JSON.parse(fs.dataset.sigs || "[]"); } catch { had = []; }
      const sig = bfBeatSig(words);
      out.push({ beat: k, orig: cbOrigCanon(g("orig")),
        sigs: [...(Array.isArray(had) ? had : []).filter((s) => s !== sig), sig].slice(-BF_MAX_SIGS), text,
        ...(imgs.length ? { imgs } : {}) });
    }
    k += 1;
  }
  return out;
}

/** An in-place line edit on a finished card (agWireInlineEdit) rewrites one beat's words, or removes the beat when
    every line of it is cleared. The notes follow, so a reworded beat's note is not flagged "beat changed": a note
    drawn unflagged on a beat whose words changed gains the new fingerprint, and a note drawn on a removed beat goes
    with it. Flagged notes are left as they are. null = nothing to write. burst: see agWireInlineEdit. */
function cbNotesAfterLineEdit(f, next, burst = null) {
  const notes = Array.isArray(f?.beat_notes) ? f.beat_notes : [];
  if (!notes.length) return null;
  const prev = cbView(f).beats || [];
  const view = cbNotesView(f);
  const ps = prev.map(bfBeatSig), ns = next.map(bfBeatSig);
  const out = notes.map((n) => ({ ...n }));
  const drop = new Set();
  if (ns.length === ps.length) {
    for (let j = 0; j < ps.length; j++) {
      if (ps[j] === ns[j] || !view[j] || view[j].flagged) continue;
      for (const k of view[j].ks) {
        const had = Array.isArray(out[k].sigs) ? out[k].sigs : [];
        // AUTOSAVE: a line saves several times while it is typed. `burst` holds the fingerprints this focus has added,
        // so each save replaces the last one instead of piling up; the note keeps one fingerprint per edit.
        const kept = burst ? had.filter((s) => !burst.has(s)) : had;
        if (burst && !had.includes(ns[j])) burst.add(ns[j]);
        out[k] = { ...out[k], beat: j, sigs: [...kept.filter((s) => s !== ns[j]), ns[j]].slice(-BF_MAX_SIGS) };
      }
    }
  } else if (ns.length === ps.length - 1) {
    let r = ns.findIndex((s, j) => s !== ps[j]);
    if (r < 0) r = ns.length;
    (view[r]?.ks || []).forEach((k) => drop.add(k));
  } else {
    return null;
  }
  return out.filter((_, k) => !drop.has(k));
}

/** A drawn note on a finished card: the same box creators get (app.css .bnote), labelled for staff, and when flagged
    "beat changed" with Keep here. The text keeps its casing and line breaks. */
function cbBeatNoteHtml(n, i, campaignId) {
  if (!n) return "";
  const imgs = cbNoteImgsLive(campaignId, n.imgs);
  if (!n.text && !imgs.length) return "";
  const long = n.text.length > CB_NOTE_FOLD || n.text.split("\n").length > 5;
  return `<div class="bnote${n.flagged ? " bnote-flagged" : ""}" data-bnote-beat="${i}">
      <div class="bnote-head"><span class="bnote-lbl">Note for creators</span>${n.flagged
        ? `<span class="bnote-why">beat changed</span><button type="button" class="bnote-keep"
            aria-label="Keep this note on beat ${i + 1}" title="It was written on another version of this beat">Keep here</button>` : ""}
        ${n.text ? `<button type="button" class="bnote-copy" aria-label="Copy the note on beat ${i + 1}">Copy</button>` : ""}</div>
      ${n.text ? `<p class="bnote-text${long ? " is-long" : ""}">${escapeHtml(n.text)}</p>` : ""}
      ${long ? `<button type="button" class="bnote-more" aria-expanded="false">Show all</button>` : ""}
      ${cbNoteImgsHtml(imgs, { where: ` on beat ${i + 1}` })}
      <span class="sr-only bnote-said" role="status" aria-live="polite"></span>
    </div>`;
}

/** Keep here: a flagged note now means this beat as it reads today (older fingerprints kept, newest last). Only this
    note's box changes on screen, nothing repaints, so a line being edited elsewhere on the card stays as typed. */
async function cbNoteKeep(btn) {
  const box = btn.closest(".bnote");
  const card = btn.closest(".cb-format[data-fid]");
  const campaignId = CAMPAIGN_VIEW?.id;
  const f = card && CB_CACHE.get(campaignId)?.formats.find((x) => x.id === card.dataset.fid);
  const i = Number(box?.dataset.bnoteBeat);
  if (!f || !Number.isInteger(i)) return;
  const beats = cbView(f).beats || [];
  const n = cbNotesView(f)[i];
  if (!n || !beats[i]) return;
  const sig = bfBeatSig(beats[i]);
  const next = (Array.isArray(f.beat_notes) ? f.beat_notes : []).filter((_, k) => !n.ks.includes(k));
  next.push({ beat: i, orig: cbOrigCanon(beats[i].orig || ""),
    sigs: [...n.sigs.filter((s) => s !== sig), sig].slice(-BF_MAX_SIGS), text: n.text,
    ...(n.imgs.length ? { imgs: n.imgs } : {}) });   // its images stay with it
  next.sort((a, b) => a.beat - b.beat);
  // Through the outbox (AUTOSAVE): a line save still on its way must not land after this and put the old notes back.
  cbOutboxPut(campaignId, f, { beat_notes: next });
  box.classList.remove("bnote-flagged");
  box.querySelector(".bnote-why")?.remove();
  (box.querySelector(".bnote-copy") || box.querySelector("button.bnote-img"))?.focus({ preventScroll: true });
  btn.remove();
}

/** Copy hands over the note exactly as stored: textContent is the source text (lowercase is CSS only). On a
    refusal the note is selected instead, so it can still be copied by hand. creator.js lynxNoteCopy is the same. */
async function cbNoteCopy(btn) {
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

/* Copy, Show all, Keep here and a note image's full size, for every note box on the page: one listener, so a
   repainted card needs no wiring. */
document.addEventListener("click", (e) => {
  const t = e.target instanceof Element ? e.target : null;
  const img = t?.closest("button.bnote-img");
  if (img) { cbNoteImgOpen(img); return; }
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
  if (copy) { cbNoteCopy(copy); return; }
  const keep = t?.closest(".bnote-keep");
  if (keep && !keep.disabled) cbNoteKeep(keep);
});

// ---------- Images in a note (owner, 2026-10-13; plan ~/.claude/plans/agency-note-images-and-scratch-formats.md) ----------
// "Make it so the note for creators can also take a screenshot or image I want them to see." Staff paste (Cmd+V), drop
// or choose up to CB_NOTE_IMG_MAX images into a beat's note in the format editor; creators see them under that note,
// as thumbnails that open full size with a Download (creator.js lynxNoteImgsHtml / lynxNoteImgOpen).
// AN IMAGE IN A NOTE IS A BRIEF FILE (supabase/brief_files.sql): bytes in the PRIVATE bucket lynxr-brief-files, a
// lynxr_brief_files row, the same (no) caps and the same creator gate (brief_file_readable: only
// creators the brief is delivered to). What makes it a NOTE image is its object key, whose third segment starts
// "note-" (bfIsNoteImg): the creator's "files from Lynx" list and the agency's "+ add file" menu leave those out, and
// the files block says which note each is in. Which note lives in the note itself: beat_notes[k].imgs =
// [{ id, path, name }], so an image moves with its note through Save, + add beat here, a regenerate, Keep here,
// Restore and Revert, and copies with it (cbCopyNoteImgs). The sent doc carries beats[i].note_images = [{ path, name }].
// TWO-PHASE in the editor: bytes go up the moment an image is pasted (a "note-" key and no row, so no creator can
// reach them); the rows are written when Save is pressed (cbNoteImgsCommit); Cancel deletes bytes nothing saved
// (cbNoteImgsDiscard); an image taken out of a note has its file deleted once that is saved (cbNoteImgsSweep).
// SHOWN THROUGH SIGNED URLS (POST /storage/v1/object/sign/<bucket>, one hour): both pages' img-src already admits the
// Supabase origin, and blob: is not admitted, so no CSP change. The PDF embeds them (cbNoteImgPdf).
// VIDEOS TOO, NO CAP (owner, 2026-11-05: "allow me to add video files as well to the briefs, along with images. Make it
// the same, like drop-in, so it's not two separate things"): the same paste, drop and + Add take videos, which sit in
// the note's row beside its images, play in the same viewer, and print as a line in the PDF. A video is told apart by
// its key's extension (bfIsVideo), so the notes and the sent doc keep their { id, path, name } shape. "I thought we
// made it infinite": a note held 4 at most; now it holds any number, like the brief.
const CB_NOTE_IMG_TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm" };
const CB_NOTE_IMG_ACCEPT = ".png,.jpg,.jpeg,.webp,.gif,.mp4,.m4v,.mov,.webm";
// One image or video: BF_MAX_FILE (5 GB), the brief's own per-file limit. Images had 10 MB until the owner hit it with a
// retina screenshot (2026-11-05: "No limits on anything ... any screenshot or any image we add will still go through").
const CB_NOTE_IMG_MAX = Infinity;         // images and videos in one note: no cap
const CB_NOTE_IMG_RE = /^campaign\/[A-Za-z0-9_][A-Za-z0-9_.-]*\/note-[A-Za-z0-9_.-]+\/[A-Za-z0-9_][A-Za-z0-9_.-]*$/;
/** True for a key cbNoteImgUpload wrote: campaign/<campaign id>/note-<random>/<file>. = creator.js lynxIsNoteImg. */
function bfIsNoteImg(path) {
  const p = String(path || "");
  return CB_NOTE_IMG_RE.test(p) && !p.includes("..");
}
/** [{ id, path }] of every image in these beat_notes. */
const cbNoteImgRefs = (notes) => (Array.isArray(notes) ? notes : [])
  .flatMap((n) => (Array.isArray(n?.imgs) ? n.imgs : []))
  .filter((m) => m && m.id && typeof m.path === "string")
  .map((m) => ({ id: m.id, path: m.path }));
/** A note's images whose file is still in the brief, once the brief's file list (BF_FILES) has loaded; all before. */
function cbNoteImgsLive(campaignId, imgs) {
  const list = (Array.isArray(imgs) ? imgs : []).filter((m) => m && m.id && bfIsNoteImg(m.path));
  const entry = campaignId ? BF_FILES.get(agSentKey("campaign", campaignId)) : null;
  if (!entry || entry.error) return list;
  const ids = new Set(entry.rows.map((r) => r.id));
  return list.filter((m) => ids.has(m.id));
}

const CB_SIGNED = new Map();   // object key -> { url, exp }: a signed URL is good for an hour; reused for 55 minutes
/** Signed URLs for note images, by object key. A key that is not a note image is never sent; one Storage refuses
    (removed, or this account may not read it) is simply missing from the answer. Never rejects. */
async function cbNoteImgSign(paths) {
  const out = new Map(), want = [];
  for (const p of new Set(paths)) {
    const hit = CB_SIGNED.get(p);
    if (hit && hit.exp > Date.now()) out.set(p, hit.url);
    else if (bfIsNoteImg(p)) want.push(p);
  }
  if (!want.length) return out;
  let got = [];
  try {
    await sbFreshToken();                      // storage answers an expired token with 400, not 401
    got = await sbFetch(`/storage/v1/object/sign/${BF_BUCKET}`, {
      method: "POST", body: JSON.stringify({ expiresIn: 3600, paths: want }),
    });
  } catch { got = []; }
  const base = `${SB_URL}/storage/v1`;
  for (const g of Array.isArray(got) ? got : []) {
    const rel = typeof g?.signedURL === "string" ? g.signedURL : "";
    const url = /^https?:\/\//.test(rel) ? rel : base + rel;
    if (!rel || !want.includes(g.path) || !url.startsWith(`${base}/object/sign/${BF_BUCKET}/`)) continue;
    CB_SIGNED.set(g.path, { url, exp: Date.now() + 55 * 60000 });
    out.set(g.path, url);
  }
  return out;
}
/** A note image or video that cannot be shown: its tile says so instead of staying an empty box. */
function cbNoteImgBad(im) {
  im.dataset.bad = "1";
  im.closest(".bnote-imgs-li")?.classList.add("is-bad");
}
/** Gives every note image or video under `root` that has no picture yet its signed URL. A video tile asks for its
    first frame (#t=0.1), which iOS Safari otherwise leaves black. */
async function cbNoteImgHydrate(root = document) {
  const imgs = [...root.querySelectorAll(":is(img, video)[data-sign-path]:not([src]):not([data-signing]):not([data-bad])")];
  if (!imgs.length) return;
  imgs.forEach((im) => { im.dataset.signing = "1"; });
  const urls = await cbNoteImgSign(imgs.map((im) => im.dataset.signPath));
  for (const im of imgs) {
    delete im.dataset.signing;
    const url = urls.get(im.dataset.signPath);
    if (url) im.src = im.tagName === "VIDEO" ? `${url}#t=0.1` : url; else cbNoteImgBad(im);
  }
}
/* Every paint path (a card, the editor, the poll, a copy) draws <img data-sign-path> with no src; this one observer
   signs them, so no paint function has to remember to. One pass per frame at most. */
let CB_SIGN_Q = false;
new MutationObserver(() => {
  if (CB_SIGN_Q) return;
  CB_SIGN_Q = true;
  requestAnimationFrame(() => { CB_SIGN_Q = false; cbNoteImgHydrate(); });
}).observe(document.documentElement, { childList: true, subtree: true });
/* A signed URL that stopped working (it expired while the page sat open, or the file was removed): sign once more,
   then give up on that tile. `error` does not bubble, hence the capture phase. */
document.addEventListener("error", (e) => {
  const im = e.target;
  if (!(im instanceof HTMLImageElement || im instanceof HTMLVideoElement) || !im.dataset.signPath) return;
  if (im.dataset.retried) { cbNoteImgBad(im); return; }
  im.dataset.retried = "1";
  CB_SIGNED.delete(im.dataset.signPath);
  im.removeAttribute("src");
  cbNoteImgHydrate(im.parentElement || document);
}, true);

/** The images in one beat's note in the open editor: its .cb-bnote-field's data-imgs. Saved ones carry `id`; ones
    uploaded since the editor opened carry size and mime instead, until Save writes their rows. */
function cbNoteImgsOf(fs) {
  try {
    const v = JSON.parse(fs?.querySelector(".cb-bnote-field")?.dataset.imgs || "[]");
    return Array.isArray(v) ? v.filter((m) => m && typeof m.path === "string") : [];
  } catch { return []; }
}
function cbNoteImgsSet(fs, imgs) {
  const box = fs?.querySelector(".cb-bnote-field");
  if (!box) return;
  box.dataset.imgs = JSON.stringify(imgs);
  cbNoteImgRowPaint(fs);
}
/** One line under a beat's note in the editor, for refused or failed images; "" clears it. */
function cbNoteImgMsg(fs, text) {
  const p = fs?.querySelector(".cb-bnote-msg");
  if (!p) return;
  p.textContent = text || "";
  p.className = `bp-msg cb-bnote-msg${text ? " show bad" : ""}`;
}
/** A chosen, dropped or pasted file as a note image, or why not. A pasted screenshot arrives as "image.png" from
    every browser, so it is named for when it was pasted, the way macOS names a screenshot. */
function cbNoteImgFile(file, pasted) {
  const dot = file.name.lastIndexOf(".");
  let ext = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : "";
  let name = file.name;
  if (pasted) {
    const byType = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" }[file.type];
    if (byType) {
      const d = new Date(), z = (n) => String(n).padStart(2, "0");
      ext = byType;
      name = `Pasted image ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} at ${z(d.getHours())}.${z(d.getMinutes())}.${z(d.getSeconds())}.${ext}`;
    }
  }
  const mime = CB_NOTE_IMG_TYPES[ext];
  if (!mime) return { why: `${file.name}: only images (PNG, JPG, WebP, GIF) or videos (MP4, MOV, WebM) go in a note` };
  if (!file.size) return { why: `${name}: the file is empty` };
  if (file.size > BF_MAX_FILE) return { why: `${name}: over ${bfSize(BF_MAX_FILE)}` };
  return { file, name: name.slice(0, 200), mime };
}
/** Uploads images into one beat's note in the open editor: the bytes only (a "note-" key, no row). Each shows as an
    "uploading · N%" tile meanwhile (fs._noteBusy), then as a thumbnail with a remove x. The brief's caps are checked
    first against what it holds, what is uploading and what this editor has not saved yet (the trigger checks again
    when Save writes the rows). An editor closed meanwhile gets its bytes deleted on arrival. */
async function cbNoteImgUpload(form, fs, files, campaignId, { pasted = false } = {}) {
  if (!form || !fs) return;
  const key = agSentKey("campaign", campaignId);
  const entry = BF_FILES.get(key);
  if (!entry || entry.error) {
    cbNoteImgMsg(fs, entry?.error === "missing"
      ? "Images need brief files installed — run supabase/brief_files.sql in the Supabase SQL editor."
      : "Wait for this brief's files to load, then try again.");
    return;
  }
  fs._noteBusy = fs._noteBusy || [];
  const fields = [...form.querySelectorAll(".cb-beat-field")];
  const pending = fields.flatMap((x) => cbNoteImgsOf(x).filter((m) => !m.id));
  const flying = [...fields.flatMap((x) => x._noteBusy || []), ...(BF_UP.get(key) || [])];
  let count = entry.rows.length + pending.length + flying.length;
  let total = entry.rows.reduce((s, r) => s + (Number(r.size) || 0), 0)
    + pending.reduce((s, m) => s + (Number(m.size) || 0), 0) + flying.reduce((s, u) => s + (Number(u.size) || 0), 0);
  const have = cbNoteImgsOf(fs).length + fs._noteBusy.length;
  const problems = [], queue = [];
  for (const file of files) {
    const c = cbNoteImgFile(file, pasted);
    if (c.why) { problems.push(c.why); continue; }
    if (have + queue.length >= CB_NOTE_IMG_MAX) { problems.push(`${c.name}: a note holds ${CB_NOTE_IMG_MAX} images`); continue; }
    if (count + 1 > BF_MAX_COUNT) { problems.push(`${c.name}: a brief holds ${BF_MAX_COUNT} files, images in notes included`); continue; }
    if (total + file.size > BF_MAX_TOTAL) { problems.push(`${c.name}: this brief's files would pass ${bfSize(BF_MAX_TOTAL)}`); continue; }
    count += 1;
    total += file.size;
    queue.push({ tmp: newId(), name: c.name, size: file.size, pct: 0, file, mime: c.mime });
  }
  cbNoteImgMsg(fs, problems.length ? `Not added — ${problems.join("; ")}.` : "");
  if (!queue.length) return;
  fs._noteBusy.push(...queue);
  cbNoteImgRowPaint(fs);
  for (const u of queue) {
    const path = `campaign/${bfSafe(String(campaignId))}/note-${bfSafe(newId())}/${bfSafe(u.name)}`;
    try {
      await sbFreshToken();
      await bfPutObject(path, u.file, u.mime, (pct) => {
        u.pct = pct;
        fs.querySelectorAll(`[data-bf-up="${u.tmp}"] .bf-pct`).forEach((el) => { el.textContent = `uploading · ${pct}%`; });
      });
      if (!form.isConnected) { sbDeleteFile(BF_BUCKET, path).catch(() => {}); continue; }   // the editor closed meanwhile
      form._noteUp = form._noteUp || new Map();   // every image this editor uploaded: Cancel deletes the unsaved ones
      form._noteUp.set(path, { path, id: null });
      cbNoteImgsSet(fs, [...cbNoteImgsOf(fs), { path, name: u.name, size: u.size, mime: u.mime }]);
      form.dispatchEvent(new Event("input", { bubbles: true }));   // the editor saves itself (AUTOSAVE)
    } catch (ex) {
      problems.push(`${u.name}: ${bfErrorSentence(ex, "upload", u.mime)}`);
    } finally {
      fs._noteBusy = fs._noteBusy.filter((x) => x.tmp !== u.tmp);
      cbNoteImgRowPaint(fs);
    }
  }
  if (problems.length) cbNoteImgMsg(fs, `Not added — ${problems.join("; ")}.`);
}
/** Save, before the notes are written: one row per image uploaded since the editor opened (one insert, so the cap
    trigger refuses all or none), then those images carry their row ids. Throws on failure; nothing else is saved. */
async function cbNoteImgsCommit(form, campaignId) {
  const todo = [];
  for (const fs of form.querySelectorAll(".cb-beat-field")) for (const m of cbNoteImgsOf(fs)) if (!m.id) todo.push({ fs, m });
  if (!todo.length) return;
  const rows = await sbFetch("/rest/v1/lynxr_brief_files?select=id,path,name,size,mime,uploaded_at", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(todo.map(({ m }) => ({ source_kind: "campaign", source_id: String(campaignId), path: m.path,
      name: String(m.name || "image").slice(0, 200), size: Number(m.size) || 1, mime: m.mime || "" }))),
  });
  const got = Array.isArray(rows) ? rows : [];
  const byPath = new Map(got.map((r) => [r.path, r]));
  for (const fs of new Set(todo.map((t) => t.fs))) {
    cbNoteImgsSet(fs, cbNoteImgsOf(fs).map((m) => {
      if (m.id) return m;
      const r = byPath.get(m.path);
      return r ? { id: r.id, path: r.path, name: r.name } : m;
    }));
  }
  const entry = BF_FILES.get(agSentKey("campaign", campaignId));
  for (const r of got) {
    const up = form._noteUp?.get(r.path);
    if (up) up.id = r.id;
    if (entry && !entry.error && !entry.rows.some((x) => x.id === r.id)) entry.rows.push(r);   // cbNoteImgsLive sees them at once
  }
  if (todo.some(({ m }) => !byPath.has(m.path))) throw new Error("0 an image's row did not come back");
}
/** The editor closed WITHOUT saving: images uploaded into it, and rows a failed Save wrote for them, are deleted
    unless a saved note points at them. Best effort, in the background. */
function cbNoteImgsDiscard(form, campaignId, f) {
  const ups = [...(form?._noteUp?.values() || [])];
  if (!ups.length) return;
  form._noteUp.clear();
  const kept = new Set(cbNoteImgRefs(f?.beat_notes).map((m) => m.id));
  (async () => {
    let rows = 0;
    for (const u of ups) {
      if (u.id && kept.has(u.id)) continue;
      try {
        if (u.id) { await bfRemove(u.id, u.path); rows += 1; }
        else { await sbFreshToken(); await sbDeleteFile(BF_BUCKET, u.path); }
      } catch { /* an orphan no list points at: storage cost, reaches no one */ }
    }
    if (rows) { await bfEnsure("campaign", campaignId, null, true); bfRepaint("campaign", campaignId); }
  })();
}
/** Deletes the note images among `candidates` ([{ id, path }]) that no note of this campaign points at any more —
    after a Save, an in-place edit that removed a beat, or a deleted format. Rows first, then bytes (bfRemove). */
async function cbNoteImgsSweep(campaignId, candidates) {
  const keep = new Set();
  for (const f of CB_CACHE.get(campaignId)?.formats || []) for (const m of cbNoteImgRefs(f.beat_notes)) keep.add(m.id);
  const gone = new Map();
  for (const c of candidates || []) if (c?.id && bfIsNoteImg(c.path) && !keep.has(c.id)) gone.set(c.id, c.path);
  if (!gone.size) return;
  for (const [id, path] of gone) {
    try { await bfRemove(id, path); } catch { /* still listed in the files block, as in no note: Remove works there */ }
  }
  await bfEnsure("campaign", campaignId, null, true);
  bfRepaint("campaign", campaignId);
}
/** The files block's second line for a note image: which note(s) it is in, by format and beat. */
function cbNoteImgWhere(campaignId, fileId) {
  const rec = CB_CACHE.get(campaignId);
  const spots = [];
  if (rec) cbSorted(rec).forEach((f, fi) => cbNotesView(f).forEach((n, bi) => {
    if (n && (n.imgs || []).some((m) => m.id === fileId)) spots.push(`format ${fi + 1} · beat ${bi + 1}`);
  }));
  return spots.length ? `in the note on ${spots.join(", ")}` : "a note image no note uses now";
}
/** After a copy (Copy to new brief, or the library's Add): each copied format's notes point at the COPIED files
    (fileMap: source file id -> target row, from bfCopyFiles). An image whose file did not copy is dropped from the copy
    (that file is already named in the result message). Returns { failed }. */
async function cbCopyNoteImgs(pairs, fileMap) {
  let failed = false;
  for (const { to } of pairs || []) {
    const notes = Array.isArray(to?.beat_notes) ? to.beat_notes : [];
    if (!notes.some((n) => Array.isArray(n?.imgs) && n.imgs.length)) continue;
    const next = notes.map((n) => {
      if (!Array.isArray(n?.imgs) || !n.imgs.length) return n;
      const { imgs, ...rest } = n;
      const moved = imgs.map((m) => fileMap.get(m.id)).filter(Boolean).map((r) => ({ id: r.id, path: r.path, name: r.name }));
      return moved.length ? { ...rest, imgs: moved } : rest;
    }).filter((n) => String(n?.text || "").trim() || (n.imgs || []).length);
    try {
      await cbPatchFormat(to.id, { beat_notes: next });
      to.beat_notes = next;
    } catch { failed = true; }
  }
  return { failed };
}
/** The PDF's note images: signed, loaded and decoded before the print dialog opens, or replaced by a line naming them.
    Stops waiting after 12 s (a slow one may then print blank). */
async function cbNoteImgPdf(imgs) {
  const miss = (im) => {
    const p = document.createElement("p");
    p.className = "cb-doc-imgmiss";
    p.textContent = `Image: ${im.alt || "image"} (open the brief in lynxr to see it)`;
    im.replaceWith(p);
  };
  const urls = await cbNoteImgSign(imgs.map((im) => im.dataset.pdfPath));
  const all = Promise.all(imgs.map(async (im) => {
    const url = urls.get(im.dataset.pdfPath);
    if (!url) { miss(im); return; }
    im.src = url;
    try { await im.decode(); } catch { if (im.isConnected) miss(im); }
  }));
  await Promise.race([all, new Promise((r) => setTimeout(r, 12000))]);
}

/** A note's images: a thumbnail each, a button that opens it full size (cbNoteImgOpen). One image shows large in its
    own shape; several show as a grid of squares (app.css .bnote-imgs). `edit` adds a remove x per image (the format
    editor); `busy` are uploads still going. The <img> has no src: cbNoteImgHydrate signs it once it is on the page. */
function cbNoteImgsHtml(imgs, { edit = false, busy = [], where = "" } = {}) {
  const list = Array.isArray(imgs) ? imgs : [];
  if (!list.length && !busy.length) return "";
  const one = list.length + busy.length === 1;
  return `<ul class="bnote-imgs${one ? " is-one" : ""}" aria-label="Images and videos in the note${where}">${list.map((m) => {
    const name = escapeHtml(m.name || "image");
    const media = bfIsVideo(m)                    // a video: its first frame and a play mark; it plays in the viewer
      ? `<video data-sign-path="${escapeHtml(m.path)}" muted playsinline preload="metadata" tabindex="-1"></video><span class="bnote-play" aria-hidden="true">${CB_PLAY_SVG}</span>`
      : `<img data-sign-path="${escapeHtml(m.path)}" alt="${name}" loading="lazy" decoding="async">`;
    return `<li class="bnote-imgs-li">
      <button type="button" class="bnote-img${bfIsVideo(m) ? " is-video" : ""}" data-name="${name}" aria-label="${bfIsVideo(m) ? "Play" : "Open"} ${name} full size">${media}</button>
      ${edit ? `<button type="button" class="cb-bnote-img-x" data-path="${escapeHtml(m.path)}" aria-label="Remove ${name} from this note" title="Remove">${CB_X_SVG}</button>` : ""}
    </li>`;
  }).join("")}${busy.map((u) => `<li class="bnote-imgs-li is-busy" data-bf-up="${escapeHtml(u.tmp)}">
      <span class="bnote-img"><span class="bf-pct">uploading · ${u.pct}%</span></span></li>`).join("")}</ul>`;
}
/** Redraws one beat's image row in the open editor (thumbnails, uploads in flight, + Add image) and nothing else. */
function cbNoteImgRowPaint(fs) {
  const row = fs?.querySelector(".cb-bnote-imgrow");
  if (!row) return;
  const imgs = cbNoteImgsOf(fs), busy = fs._noteBusy || [];
  row.querySelector(":scope > .bnote-imgs")?.remove();
  const html = cbNoteImgsHtml(imgs, { edit: true, busy });
  if (html) row.insertAdjacentHTML("afterbegin", html);
  const add = row.querySelector(".cb-bnote-add");
  if (add) add.hidden = imgs.length + busy.length >= CB_NOTE_IMG_MAX;
}
/** A beat's "note for creators" in the editor: the words, then its images and videos. The rule for them is shown before
    any is added (CLAUDE.md, input rules up front). The paste/drop/choose/remove wiring is cbBindCard's, delegated on the form. */
function cbBeatNoteFieldHtml(note) {
  const imgs = Array.isArray(note?.imgs) ? note.imgs : [];
  return `<div class="cb-bnote-field" data-imgs="${escapeHtml(JSON.stringify(imgs.map(({ id, path, name }) => ({ id, path, name }))))}">
      <label class="ce-field"><span class="lbl">Note for creators <span class="cb-aud">(they can copy it)</span></span>
        <textarea class="grow" rows="1" data-bt="note" placeholder="A prompt, caption or link for this beat">${escapeHtml(note?.text || "")}</textarea></label>
      <div class="cb-bnote-imgrow">${cbNoteImgsHtml(imgs, { edit: true })}<label class="cb-bnote-add"${imgs.length >= CB_NOTE_IMG_MAX ? " hidden" : ""}><span aria-hidden="true">+</span> Add image or video<input type="file" class="sr-only" multiple accept="${CB_NOTE_IMG_ACCEPT}"></label>
        <span class="lbl cb-bnote-imgrule">or paste or drop them · images or MP4, MOV, WebM videos · up to ${bfSize(BF_MAX_FILE)} each</span></div>
      <p class="bp-msg cb-bnote-msg" role="status" aria-live="polite"></p>
    </div>`;
}
/** Full size, in a <dialog> over the page: Esc, the x or a click outside the picture closes it, and focus goes back to
    the thumbnail. Staff see the picture and its name; creator.js's copy adds Download. One dialog, made on first use.
    A video plays there with its controls, and stops when the dialog closes. */
function cbNoteImgOpen(btn) {
  const small = btn.querySelector("img, video");
  if (!small?.src) return;
  let dlg = document.getElementById("bnote-viewer");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "bnote-viewer";
    dlg.className = "bnote-viewer";
    dlg.setAttribute("aria-label", "Image");
    dlg.innerHTML = `<div class="bnote-viewer-bar"><span class="bnote-viewer-name"></span>
        <button type="button" class="ghost icon-only bnote-viewer-x" aria-label="Close">${CB_X_SVG}</button></div>
      <img class="bnote-viewer-img" alt="">
      <video class="bnote-viewer-vid" controls playsinline hidden></video>`;
    document.body.appendChild(dlg);
    dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest(".bnote-viewer-x")) dlg.close(); });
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
  dlg.querySelector(".bnote-viewer-name").textContent = btn.dataset.name || "";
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

// ---- Staff-action request bodies (Step 13's buttons send these verbatim) ----
const cbRetryBody = () => ({
  status: "queued", attempts: 0, retry_at: null, error_kind: "", error_detail: "",
  retryable: true, phase: "",
});
const cbRegenerateBody = (f, note, mode) => ({
  status: "queued", job: f.analysis ? "script" : "read", regen_note: mode === "verbatim" ? "" : (note || ""),
  attempts: 0, retry_at: null, error_kind: "", error_detail: "", phase: "",
  ...(mode && CB_COLS === true ? { script_mode: mode } : {}),
});
const cbReplaceLinkBody = (url, mode) => ({
  source_url: url, job: "read", status: "queued", source: null, analysis: null,
  script: null, script_prev: null, edited: null, attempts: 0, retry_at: null,
  error_kind: "", error_detail: "", phase: "",
  ...(mode && CB_COLS === true ? { script_mode: mode } : {}),
});
const cbRestoreBody = (f) => ({
  script: f.script_prev.script, edited: f.script_prev.edited,
  script_prev: { script: f.script, edited: f.edited },
});

/** The ONLY definition of what a creator sees. Only "done" formats, position
    order, renumbered 1..N. Never includes strategy_note, internal_note,
    internal_notes, fit/fit_reason, analysis, regen_note, brand_context
    internals or status — those are agency-only and must never export. */
function campaignDocHtml(campaign, formats, client) {
  const bc = campaign.brand_context || {};
  const done = formats.filter((f) => f.status === "done");
  const created = (campaign.created_at || "").slice(0, 10);
  const rows = done.map((f, i) => {
    const v = cbView(f);
    const setup = [["Setting", v.setting], ["Lighting", v.lighting], ["Framing", v.framing], ["Audio", v.audio]]
      .filter(([, val]) => val)
      .map(([lbl, val]) => `<p><strong>${lbl}:</strong> ${escapeHtml(val)}</p>`).join("");
    const notes = cbNotesView(f);                // a beat's note prints under its lines (plan agency-beat-notes)
    const beats = (v.beats || []).map((b, bi) => {
      const parts = [];
      if (b.say) parts.push(`<strong>Say:</strong> “${escapeHtml(b.say)}”`);
      if (b.do) parts.push(`<strong>Do:</strong> ${escapeHtml(b.do)}`);
      if (b.show) parts.push(`<strong>On screen:</strong> “${escapeHtml(b.show)}”`);
      /* A note's images are EMBEDDED (cbSavePdf signs and loads them before printing): a link to a private object is
         dead on paper and a signed one dies in an hour (plan agency-note-images-and-scratch-formats). */
      const n = notes[bi];
      const imgs = n ? cbNoteImgsLive(f.campaign_id, n.imgs) : [];
      const note = n && (n.text || imgs.length)
        ? `<p class="cb-doc-bnote"><strong>Note:</strong> ${escapeHtml(n.text)}</p>${imgs.length ? `<div class="cb-doc-imgs">${imgs.map((m) =>
          bfIsVideo(m)                           // paper cannot play one: name it
            ? `<p class="cb-doc-imgmiss">Video: ${escapeHtml(m.name || "video")} (open the brief in lynxr to watch it)</p>`
            : `<img data-pdf-path="${escapeHtml(m.path)}" alt="${escapeHtml(m.name || "image")}">`).join("")}</div>` : ""}`
        : "";
      // A beat with no time (written from scratch, or added by staff) prints no empty "[]".
      return `<li>${b.t ? `[${escapeHtml(b.t)}] ` : ""}${parts.join("<br>")}${note}</li>`;
    }).join("");
    // Written from scratch: there is no original video, so no line about one (cbIsScratch).
    const scratch = cbIsScratch(f);
    const href = scratch ? "" : safeUrl(f.source_url);
    // The original video sits directly under the title, kept on the same page
    // as it (.cb-doc-head). A worded link for the PDF, and the address itself
    // as plain text beneath it, so a paper print or a viewer that strips link
    // annotations still carries the video.
    return `<section>
      <div class="cb-doc-head">
        <h2>${i + 1}. ${escapeHtml(v.title || v.hook || "Untitled format")}</h2>
        ${scratch ? "" : `<p class="cb-doc-video">${href
          ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">Watch the original video</a>`
          : `<strong>Original video</strong>`}<br><span class="cb-doc-url">${escapeHtml(f.source_url || "")}</span></p>`}
      </div>
      ${cbNeedsAll(f).length ? `<p><strong>Needs:</strong> ${escapeHtml(cbNeedsAll(f).join(" • "))}</p>` : ""}
      ${setup}
      <ol>${beats}</ol>
      <p><strong>Post caption:</strong> ${escapeHtml(v.caption || "")}</p>
      ${v.creator_note ? `<p><strong>Note:</strong> ${escapeHtml(v.creator_note)}</p>` : ""}
    </section>`;
  }).join("");
  return `<article class="cb-doc"><h1>${escapeHtml(campaign.name || "")}</h1>
    <p class="cb-doc-sub">${escapeHtml(bc.name || client?.company || "")} · ${escapeHtml(created)}</p>
    ${campaign.instructions ? `<h2>Campaign requirements</h2><p>${escapeHtml(campaign.instructions)}</p>` : ""}
    ${rows}</article>`;
}

function campaignDocText(campaign, formats, client) {
  const bc = campaign.brand_context || {};
  const done = formats.filter((f) => f.status === "done");
  const created = (campaign.created_at || "").slice(0, 10);
  const lines = [campaign.name || "", `${bc.name || client?.company || ""} · ${created}`, ""];
  if (campaign.instructions) lines.push("CAMPAIGN REQUIREMENTS", campaign.instructions, "");
  done.forEach((f, i) => {
    const v = cbView(f);
    lines.push(`${i + 1}. ${v.title || v.hook || "Untitled format"}`);
    lines.push(`Watch the original video: ${f.source_url || ""}`);
    if (cbNeedsAll(f).length) lines.push(`Needs: ${cbNeedsAll(f).join(" • ")}`);
    for (const [lbl, val] of [["Setting", v.setting], ["Lighting", v.lighting], ["Framing", v.framing], ["Audio", v.audio]]) {
      if (val) lines.push(`${lbl}: ${val}`);
    }
    (v.beats || []).forEach((b) => {
      const parts = [];
      if (b.say) parts.push(`Say: "${b.say}"`);
      if (b.do) parts.push(`Do: ${b.do}`);
      if (b.show) parts.push(`On screen: "${b.show}"`);
      lines.push(`[${b.t || ""}] ${parts.join(" / ")}`);
    });
    lines.push(`Post caption: ${v.caption || ""}`);
    if (v.creator_note) lines.push(`Note: ${v.creator_note}`);
    lines.push("");
  });
  return lines.join("\n");
}

// ---- Campaign briefs: interface (plan Steps 10-14) ----
// Everything a staff member sees and presses for campaign briefs. The data
// layer above is the only thing that talks to Supabase; nothing below builds a
// request of its own. Styles live in the CAMPAIGN BRIEFS block at the very end
// of app.css (CSS ORDER TRAP, see HANDOFF). CSP: no style="" attribute anywhere
// here — the progress bar and textarea heights are set through CSSOM.

const CB_EXACT_CHIP = `<span class="chip cb-exact" title="The video's own words and shots, word for word — not rewritten for the client">kept exactly</span>`;
const CB_SCRATCH_CHIP = `<span class="chip cb-scratch" title="Written here, with no video to work from">written from scratch</span>`;
const CB_ICON = {
  up: `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>`,
  down: `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>`,
  edit: `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16.8 3.8a2.1 2.1 0 0 1 3 3L8.5 18.1l-4 1 1-4z"/><path d="M14.5 6.1l3.4 3.4"/></svg>`,
  regen: `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.35-5.65"/><path d="M20 4v5h-5"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`,
  send: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>`,
};

/* Session-only editor state, ids only (the BP_EDITING pattern): the working
   copy lives in the form fields until Save, so Cancel needs no undo buffer. */
const CB_EDITING = new Set();     // format ids with the edit form open
const CB_REGEN = new Set();       // format ids with the "what should change?" row open
const CB_REPLACE = new Set();     // failed format ids with the replace-link row open
let CB_FIELD_EDIT = null;         // { id, field: "name" | "instructions" | "internal_notes" | "brand" }
const CB_AGENCY_OPEN = new Set(); // campaign ids whose agency-only <details> is open
let CB_POLL_T = null, CB_POLL_ID = null, CB_POLL_BUSY = false;
let CB_PENDING = false;           // a poll found changes it could not paint yet
let CB_LIST_T = null;
const CB_LIST_BUSY = new Set();
const CB_LOADING = new Set();
const CB_LOAD_ERR = new Map();    // campaign id -> cbError kind of the failed first load
let CB_LANE = null;               // { value, at, fetching }
let CB_ADD_KEEP = null;           // { id, values } typed add-video rows carried across a repaint

/* ---------- AUTOSAVE (owner, 2026-11-02: "When people make edits to a script or beats or whatever, get rid of the check
   line, and just when they edit it, it saves automatically" — a CM rewrote a whole script, never pressed the tick, and
   lost all of it. Plan: ~/.claude/plans/autosave-edits.md) ----------
   Typed words are never only on screen. Three layers, all keyed by the signed-in account (agUid):
     1. LINE DRAFTS — agWireInlineEdit copies every keystroke to localStorage (lynxr_line_draft:…) until the line's save
        lands, and puts it back the next time that line is drawn while it still reads what it read before the edit.
     2. FORMAT-EDITOR DRAFTS — the pencil editor copies every change (lynxr_fmt_draft:<uid>:<fid>) until it has been
        handed to the outbox; a reload reopens the editor with it (cbOutboxOverlay, cbEdView).
     3. THE OUTBOX — a campaign format's changed fields (CB_OUTBOX, mirrored to lynxr_cb_outbox:<uid>), PATCHed in the
        background, retried on AG_RETRY_MS until they land, resumed at the next load (cbOutboxResume / cbOutboxOverlay),
        and laid back over every fetch of that format, so a poll never paints the saved version over them. The PATCH
        only applies to the same finished version of the format (status=eq.done and the same finished_at): a format
        regenerated meanwhile is never written over (process_campaigns moves `edited` into script_prev when it
        finishes). Every other write of `edited` or `beat_notes` goes through the outbox (Keep here, Revert to
        generated) or waits for it (regenerate, restore, send). */
const AG_AUTOSAVE_MS = 1500;          // a pause this long while typing saves
const AG_AUTOSAVE_MAX_MS = 10000;     // typing on without a pause still saves this often
const AG_RETRY_MS = [2000, 5000, 10000, 20000, 30000, 60000];   // a failed save tries again on this ladder, then every minute
const AG_DRAFT_DAYS = 14;             // drafts and outbox entries older than this are dropped at load
const CB_OUTBOX_HOLD_MS = 15000;      // a landed save is laid over fetches this long (a poll that left before it landed)
const AG_PAGE_LOAD = Math.random().toString(36).slice(2);   // which page load wrote a format-editor draft
const agUid = () => SB_UID || "anon";
const CB_OUTBOX = new Map();          // fid -> { campaignId, body, rev, finished, at, tries, timer, flying, again, acked, ackedAt, stopped, restored }
const CB_SAVE_STATE = new Map();      // fid -> "saving" | "saved" | "failed" | "stopped": the card head's status, kept across repaints
const CB_NOTICE = new Map();          // fid -> { text, tone, until }: a card message that must survive repaints for a while
let CB_OUTBOX_RESUMED = false, AG_DRAFTS_SWEPT = false, AG_FLUSHING = false;
const CB_SAVE_WORDS = { saving: "Saving…", saved: "Saved", failed: "Couldn't save · retrying", stopped: "Couldn't save" };
const CB_RESTORED_TEXT = "Restored edits from this browser that hadn't saved yet.";
const CB_UNSAVED_TEXT = "Your last edits haven't saved yet, so this waited. Try again once the card says saved.";
const CB_UNSAVED_SEND = "Some edits on this brief haven't saved yet, so nothing was sent. Wait until the cards say saved, then send.";
const cbOutboxKey = () => `lynxr_cb_outbox:${agUid()}`;
const cbEdDraftKey = (fid) => `lynxr_fmt_draft:${agUid()}:${fid}`;
const agClone = (v) => JSON.parse(JSON.stringify(v));
/** The same finished version of a format: finished_at compared as a moment, not as text (PostgREST and the browser write
    the same moment differently). */
const cbSameFinish = (a, b) => (!a && !b) || (!!a && !!b && Date.parse(a) === Date.parse(b));

/** The card's one quiet status, in its head (cbSaveHtml draws it on every render from CB_SAVE_STATE). */
function cbSavePaint(fid, state) {
  if (state) CB_SAVE_STATE.set(fid, state); else CB_SAVE_STATE.delete(fid);
  const el = document.getElementById(`cb-save-${fid}`);
  if (!el) return;
  el.textContent = CB_SAVE_WORDS[state] || "";
  el.classList.toggle("bad", state === "failed" || state === "stopped");
  el.hidden = !state;
}
function cbSaveHtml(fid) {
  const st = CB_SAVE_STATE.get(fid) || "";
  return `<span class="ag-save${st === "failed" || st === "stopped" ? " bad" : ""}" id="cb-save-${escapeHtml(fid)}" role="status"`
    + ` aria-live="polite"${st ? "" : " hidden"}>${escapeHtml(CB_SAVE_WORDS[st] || "")}</span>`;
}
/** A message on a format card that a repaint must not wipe (cbBindCard shows it again until `ms` has passed). */
function cbNotice(fid, text, tone, ms) {
  CB_NOTICE.set(fid, { text, tone, until: Date.now() + ms });
  cbMsg(document.getElementById(`cb-fmsg-${fid}`), text, tone, tone === "bad");
}

function cbOutboxStore() {
  const out = {};
  for (const [fid, o] of CB_OUTBOX) if (o.body) out[fid] = { campaignId: o.campaignId, body: o.body, finished: o.finished ?? null, at: o.at };
  try {
    if (Object.keys(out).length) localStorage.setItem(cbOutboxKey(), JSON.stringify(out));
    else localStorage.removeItem(cbOutboxKey());
  } catch { /* private window or full storage: the in-memory outbox still saves */ }
}
/** Take in what an earlier visit left in localStorage (entries not already in memory), once per entry. */
function cbOutboxLoad() {
  const cutoff = Date.now() - AG_DRAFT_DAYS * 864e5;
  if (!AG_DRAFTS_SWEPT) {                  // once per page load: forget drafts nobody came back for
    AG_DRAFTS_SWEPT = true;
    try {
      for (const k of Object.keys(localStorage)) {
        if (!k.startsWith("lynxr_line_draft:") && !k.startsWith("lynxr_fmt_draft:")) continue;
        let at = 0;
        try { at = Date.parse(JSON.parse(localStorage.getItem(k))?.at || ""); } catch { at = 0; }
        if (!(at > cutoff)) localStorage.removeItem(k);
      }
    } catch { /* private window */ }
  }
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(cbOutboxKey())) || {}; } catch { saved = {}; }
  for (const [fid, s] of Object.entries(saved)) {
    if (!s?.body || CB_OUTBOX.has(fid) || !(Date.parse(s.at || "") > cutoff)) continue;
    CB_OUTBOX.set(fid, { campaignId: s.campaignId, body: s.body, finished: s.finished ?? null, at: s.at, rev: 1, tries: 0, restored: true });
    cbNotice(fid, CB_RESTORED_TEXT, "good", 10000);
  }
}
/** Hand a format's changed fields to the outbox: the cache shows them at once, localStorage keeps them, and the PATCH
    goes now (or right after the one in flight). `body` holds whole top-level fields (edited, beat_notes, staff_needs,
    internal_note); a later put of the same field replaces it. */
function cbOutboxPut(campaignId, f, body) {
  const copy = agClone(body);
  const o = CB_OUTBOX.get(f.id) || { campaignId, rev: 0, tries: 0 };
  o.body = { ...(o.body || {}), ...copy };
  o.rev += 1;
  o.at = new Date().toISOString();
  o.campaignId = campaignId;
  o.finished = f.finished_at ?? null;
  o.acked = null; o.stopped = false; o.restored = false;
  CB_OUTBOX.set(f.id, o);
  CB_NOTICE.delete(f.id);
  Object.assign(f, agClone(copy));
  cbOutboxStore();
  cbSavePaint(f.id, "saving");
  cbOutboxKick(f.id, 0);
}
function cbOutboxKick(fid, wait) {
  const o = CB_OUTBOX.get(fid);
  if (!o) return;
  clearTimeout(o.timer);
  o.timer = setTimeout(() => { o.timer = null; cbOutboxSend(fid); }, wait);
}
/** One PATCH of everything the outbox holds for this format. Resolves true once it has landed (or there was nothing). */
function cbOutboxSend(fid, { keepalive = false } = {}) {
  const o = CB_OUTBOX.get(fid);
  if (!o || !o.body) return Promise.resolve(true);
  if (o.stopped) return Promise.resolve(false);
  if (o.flying) { o.again = true; return o.flying; }
  clearTimeout(o.timer); o.timer = null;
  const rev = o.rev, body = o.body;
  // return=representation in every mode: no row back means nothing changed, which is never "saved".
  const patch = (fin) => sbFetch(`/rest/v1/lynxr_campaign_formats?id=eq.${encodeURIComponent(fid)}&status=eq.done`
    + `&${fin ? `finished_at=eq.${encodeURIComponent(fin)}` : "finished_at=is.null"}&select=id`,
    { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(body), keepalive });
  o.flying = (async () => {
    try {
      let rows = await patch(o.finished);
      if (!Array.isArray(rows) || !rows.length) {
        // Nothing changed. Ask the row why before giving up: only a format regenerated, deleted or out of this
        // account's reach is "gone"; the same moment written another way is not.
        const now = await sbFetch(`/rest/v1/lynxr_campaign_formats?id=eq.${encodeURIComponent(fid)}&select=status,finished_at`);
        const r = Array.isArray(now) ? now[0] : null;
        if (r && r.status === "done" && cbSameFinish(r.finished_at, o.finished)) { o.finished = r.finished_at || null; rows = await patch(o.finished); }
      }
      if (!Array.isArray(rows) || !rows.length) throw new Error("409 not applied");
      o.tries = 0;
      if (o.rev === rev) {
        o.body = null; o.acked = body; o.ackedAt = Date.now();
        cbSavePaint(fid, "saved");
      } else o.again = true;                    // typed again while it flew: the rest goes next
      return true;
    } catch (ex) {
      const kind = /^409 not applied/.test(String(ex?.message || "")) ? "gone" : cbError(ex);
      if (kind === "other") {
        o.tries += 1;
        cbSavePaint(fid, "failed");
        cbOutboxKick(fid, AG_RETRY_MS[Math.min(o.tries - 1, AG_RETRY_MS.length - 1)]);
      } else {
        o.stopped = true;
        if (kind === "gone") o.body = null;     // nothing to resume: the format moved on without these words
        cbSavePaint(fid, "stopped");
        cbNotice(fid, kind === "gone"
          ? "This format changed while you were editing (it is regenerating, was deleted, or this account can't edit it any more), so the last edit wasn't saved."
          : cbErrorSentence(ex, "save"), "bad", 60000);
      }
      return false;
    } finally {
      o.flying = null;
      cbOutboxStore();
      if (o.again) { o.again = false; if (o.body && !o.stopped) cbOutboxKick(fid, 0); }
    }
  })();
  return o.flying;
}
/** Everything this format has in the outbox, on the server now. true = nothing left unsaved. */
async function cbOutboxFlush(fid) {
  for (let i = 0; i < 4; i++) {
    const o = CB_OUTBOX.get(fid);
    if (!o) return true;
    if (o.stopped) return !o.body;
    if (o.flying) { await o.flying; continue; }
    if (!o.body) return true;
    if (!(await cbOutboxSend(fid))) return false;
  }
  const o = CB_OUTBOX.get(fid);
  return !o || (!o.body && !o.stopped);
}
async function cbOutboxFlushCampaign(campaignId) {
  const fids = [...CB_OUTBOX].filter(([, o]) => o.campaignId === campaignId).map(([fid]) => fid);
  return (await Promise.all(fids.map((fid) => cbOutboxFlush(fid)))).every(Boolean);
}
/** A deleted format: forget its outbox entry and every draft of it. */
function cbOutboxDrop(fid) {
  const o = CB_OUTBOX.get(fid);
  if (o) clearTimeout(o.timer);
  CB_OUTBOX.delete(fid);
  cbOutboxStore();
  cbSavePaint(fid, "");
  try {
    localStorage.removeItem(cbEdDraftKey(fid));
    for (const k of Object.keys(localStorage)) if (k.startsWith(`lynxr_line_draft:${agUid()}:cb:${fid}:`)) localStorage.removeItem(k);
  } catch { /* private window */ }
}
/** Once per page load, at the first render after sign-in: send what an earlier visit left in the outbox, whichever brief
    it belongs to (the PATCH's status and finished_at filters keep it off a format regenerated since). */
function cbOutboxResume() {
  if (CB_OUTBOX_RESUMED || !SB_UID) return;
  CB_OUTBOX_RESUMED = true;
  cbOutboxLoad();
  for (const [fid, o] of CB_OUTBOX) {
    if (!o.body || o.flying || o.stopped) continue;
    o.restored = false;
    cbSavePaint(fid, "saving");
    cbOutboxKick(fid, 0);
  }
}
/** After every fetch of a campaign's formats (cbLoadCampaign, cbPoll): lay what this browser has not saved yet back over
    the fresh rows, send entries restored from localStorage, forget entries whose format is gone or was regenerated, and
    reopen a format editor that was left with a draft. */
function cbOutboxOverlay(campaignId) {
  cbOutboxLoad();
  const rec = CB_CACHE.get(campaignId);
  if (!rec) return;
  const byId = new Map(rec.formats.map((f) => [f.id, f]));
  for (const [fid, o] of [...CB_OUTBOX]) {
    if (o.campaignId !== campaignId) continue;
    const f = byId.get(fid);
    if (!f) { if (!o.flying) CB_OUTBOX.delete(fid); continue; }       // the format was deleted
    const same = f.status === "done" && cbSameFinish(f.finished_at, o.finished);
    if (o.body) {
      if (!same) {
        if (o.flying) continue;                                       // its PATCH will find out and say so
        CB_OUTBOX.delete(fid); cbSavePaint(fid, "");                  // regenerated meanwhile: never write old words over it
        cbNotice(fid, "This format was regenerated, so an edit that hadn't saved yet wasn't applied.", "bad", 60000);
        continue;
      }
      Object.assign(f, agClone(o.body));
      if (o.restored && !o.stopped && !o.flying) { o.restored = false; cbSavePaint(fid, "saving"); cbOutboxKick(fid, 0); }
    } else if (o.acked && same && Date.now() - o.ackedAt < CB_OUTBOX_HOLD_MS) {
      Object.assign(f, agClone(o.acked));
    } else if (!o.stopped && !o.flying) {
      CB_OUTBOX.delete(fid);
    }
  }
  cbOutboxStore();
  // A format editor left with a draft it had not handed over (a reload, a tab that died, a refused value) opens again.
  for (const f of rec.formats) {
    if (f.status !== "done" || CB_EDITING.has(f.id)) continue;
    const d = cbEdDraftRead(f.id);
    if (!d || d.campaignId !== campaignId) continue;
    CB_EDITING.add(f.id);
    if (d.load !== AG_PAGE_LOAD) cbNotice(f.id, CB_RESTORED_TEXT, "good", 10000);
  }
}
function cbEdDraftRead(fid) {
  try { const d = JSON.parse(localStorage.getItem(cbEdDraftKey(fid))); return d && d.body ? d : null; } catch { return null; }
}
/** The format as its editor should show it: this browser's unsaved editor draft laid over the cache, when there is one. */
function cbEdView(f) {
  const d = cbEdDraftRead(f.id);
  if (!d) return f;
  return { ...f, ...(d.body.edited ? { edited: d.body.edited } : {}), internal_note: d.body.internal_note ?? f.internal_note,
    ...("staff_needs" in d.body ? { staff_needs: d.body.staff_needs } : {}), ...(Array.isArray(d.notes) ? { beat_notes: d.notes } : {}) };
}
/** Save, now, every script line typed in and not yet saved and every open format editor (a view change, the tab going
    away). A line's save into the outbox happens synchronously inside this call; the network follows. */
function agFlushAll() {
  if (AG_FLUSHING) return;
  AG_FLUSHING = true;
  try {
    document.querySelectorAll("[data-edit][data-ag].is-dirty").forEach((el) => { if (!el.dataset.saving) el._commitNow?.(); });
    document.querySelectorAll("form.cb-editor").forEach((form) => form._flushNow?.());
  } finally { AG_FLUSHING = false; }
}
/** A save that failed and has not landed since, or a value that cannot be saved: the one case worth the browser's
    leave-page prompt (an ordinary save in flight is already on this device). */
function agSaveFailing() {
  return [...CB_OUTBOX.values()].some((o) => o.body && (o.tries > 0 || o.stopped))
    || [...document.querySelectorAll("[data-edit][data-ag].is-dirty")].some((el) => el._retryN > 0 || el._refused)
    || [...document.querySelectorAll("form.cb-editor")].some((form) => form._refused);
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { agFlushAll(); return; }
  for (const [fid, o] of CB_OUTBOX) if (o.body && !o.flying && !o.stopped) cbOutboxKick(fid, 0);   // back: retry now
});
addEventListener("online", () => { for (const [fid, o] of CB_OUTBOX) if (o.body && !o.flying && !o.stopped) cbOutboxKick(fid, 0); });
addEventListener("pagehide", () => {
  agFlushAll();
  for (const [fid, o] of CB_OUTBOX) if (o.body && !o.stopped) cbOutboxSend(fid, { keepalive: true });
});
addEventListener("beforeunload", (e) => {
  agFlushAll();
  if (agSaveFailing()) { e.preventDefault(); e.returnValue = ""; }
});

/* THE FORMAT LIBRARY (plan: ~/.claude/plans/campaign-format-library.md, 2026-09-25). Every READY
   format of this client's OTHER campaign briefs, grouped by brief, newest first, added to the open
   brief as a COPY born status "done" — the worker never claims it and no model is called. Keyed by
   the OPEN brief's id: its library is "every brief but this one". */
const CB_LIB = new Map();          // open campaign id -> { clientId, groups: [{ c, formats, files }], at } | { error, at }
const CB_LIB_LOADING = new Set();  // open campaign ids with a library load in flight
const CB_LIB_OPEN = new Map();     // open campaign id -> library <details> open (true) / shut (false), once toggled
const CB_LIB_GROUPS = new Map();   // open campaign id -> Set of group (source campaign) ids shown open
const CB_LIB_Q = new Map();        // open campaign id -> the filter's text
let CB_LIB_BUSY = false;           // a library copy is in flight: every Add is disabled
let CB_COPYING = false;            // "Copy to new brief" is in flight
const CB_LIB_FILTER_AT = 12;       // the filter box shows above this many formats

const cbPlural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Grow a textarea.grow to its content. Skipped while the field is not laid
    out (hidden box, closed <details>) — scrollHeight is 0 there and would pin
    the box at zero height; reveal handlers call it again. */
function cbGrow(t) {
  if (!t.getClientRects().length) { t.style.height = ""; return; }
  t.style.height = "auto";
  t.style.height = t.scrollHeight + 2 + "px";
}
function cbWireGrow(root) {
  root.querySelectorAll("textarea.grow").forEach((t) => {
    cbGrow(t);
    if (t.dataset.cbGrow) return;
    t.dataset.cbGrow = "1";
    t.addEventListener("input", () => cbGrow(t));
  });
  root.querySelectorAll("details").forEach((d) => {
    if (d.dataset.cbGrow) return;
    d.dataset.cbGrow = "1";
    d.addEventListener("toggle", () => d.querySelectorAll("textarea.grow").forEach(cbGrow));
  });
}

/** Inline feedback line (.bp-msg). Confirmations fade; errors stay (sticky). */
const CB_MSG_T = new Map();
function cbMsg(el, text, tone, sticky) {
  if (!el) return;
  el.textContent = text;
  el.className = `bp-msg cb-msg show${tone ? " " + tone : ""}`;
  clearTimeout(CB_MSG_T.get(el.id));
  if (!sticky) {
    const id = el.id;
    CB_MSG_T.set(id, setTimeout(() => {
      const e2 = document.getElementById(id);
      if (e2) e2.className = "bp-msg cb-msg";
    }, 4500));
  }
}

function cbErrorSentence(ex, verb) {
  const kind = cbError(ex);
  if (kind === "missing") return "Campaign briefs aren't installed yet — run supabase/campaigns.sql in the Supabase SQL editor.";
  if (kind === "denied") return `This account can't ${verb} campaign briefs.`;
  return `Couldn't ${verb} — check the connection and try again.`;
}

/** Work that exists only in this page until it is sent. startLiveSync checks
    this so a teammate's client edit never repaints it away. */
function cbUnsavedWork() {
  // Any typed link row — the new-brief composer's or the campaign view's
  // add-videos rows — plus a named or instructed composer. The name field is
  // empty by default (its "Brief N" is only a placeholder), so any value in it
  // was typed.
  if ([...document.querySelectorAll(".cb-row-input")].some((i) => i.value.trim())) return true;
  if ((document.getElementById("cb-name")?.value || "").trim()) return true;
  if ((document.getElementById("cb-instructions")?.value || "").trim()) return true;
  if ((document.getElementById("cm-inv-email")?.value || "").trim()) return true;   // a half-typed CM invite (cmCrewBodyHtml)
  if (document.querySelector("#cl-crew .rost-brand-form")) return true;   // a creator's brands being edited on a client page
  if (document.querySelector("#cl-brand-box:not([hidden])")) return true;
  if (document.getElementById("cl-add-form")) return true;   // the Add client view is open
  return CB_EDITING.size > 0 || CB_REGEN.size > 0 || CB_REPLACE.size > 0 || !!CB_FIELD_EDIT;
}

// ---------- Link rows: one input per video ----------
/* Used by the new-brief composer and the campaign view's "add videos" box.
   Every rule about a link still comes from cbParseLinks: each row is parsed
   top to bottom with the links above it (and the campaign's existing ones) as
   the duplicate set, so a row's badge and the summary can never disagree with
   what submit sends. URLs never contain whitespace, so a paste or an input
   holding several tokens is split into consecutive rows. */
let CB_ROW_SEQ = 0;
const CB_X_SVG = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;

/** The per-video "keep it exactly" switch (cofounder, 2026-10-04). Off (the default) = lynxr rewrites the
    video for the client; on = script_mode "verbatim": the format is the video's own words and shots,
    nothing rewritten, and no script call is made. Reuses .cb-check, the composer's checkbox look. */
function cbKeepHtml(checked) {
  return `<label class="cb-check cb-keep" title="Off: lynxr rewrites this video for the client. On: the format is the video's own words and shots, word for word.">
    <input type="checkbox" class="cb-keep-box"${checked ? " checked" : ""}>
    <span>Keep it exactly <span class="cb-aud">— the video's own words and shots, no rewrite</span></span></label>`;
}

function cbRowHtml() {
  const id = `cb-row-${++CB_ROW_SEQ}`;
  return `<div class="cb-row">
    <label class="cb-row-lbl" for="${id}">Video</label>
    <div class="composer-row cb-row-field">
      <input type="url" class="cb-row-input cb-raw" id="${id}" aria-describedby="${id}-st"
        placeholder="Paste a TikTok or Instagram link" autocomplete="off" autocapitalize="off" spellcheck="false">
      <span class="bp-plat cb-row-badge" id="${id}-st"></span>
      <button type="button" class="ghost icon-only cb-row-del" aria-label="Remove video">${CB_X_SVG}</button>
    </div>
    ${cbKeepHtml(false)}
  </div>`;
}

/** kind: "compose" | "add". Numbering starts at `startNo`; at most `max` rows. */
function cbRowsHtml(kind, startNo, max) {
  return `<div class="cb-rows" data-rows="${kind}" data-start="${startNo}" data-max="${max}">
    <div class="cb-row-list">${cbRowHtml()}</div>
    <div class="cb-rows-foot">
      <button type="button" class="ghost cb-small cb-row-add">+ Add video</button>
      <span class="lbl cb-row-cap"></span>
    </div>
    <p class="bp-msg cb-msg" id="cb-rowmsg-${kind}" role="status" aria-live="polite"></p>
  </div>`;
}

/** Parse every row in order. Returns [{input, value, r}] — r is the
    cbParseLinks row for that input, or null when it is empty. */
function cbRowsParse(rowsEl, existing = new Set()) {
  const seen = new Set(existing);
  return [...rowsEl.querySelectorAll(".cb-row-input")].map((input) => {
    const value = input.value.trim();
    const r = value ? cbParseLinks(value, seen)[0] || null : null;
    if (r?.ok) seen.add(canonUrl(r.url));
    return { input, value, r, keep: !!input.closest(".cb-row")?.querySelector(".cb-keep-box")?.checked };
  });
}

function cbRowsCount(parsed) {
  const filled = parsed.filter((p) => p.r);
  const ready = filled.filter((p) => p.r.ok).length;
  return { ready, skipped: filled.length - ready };
}

const cbWhySentence = (why) => why === "youtube" ? "YouTube isn't supported yet."
  : why === "duplicate" ? "That video is already in the list."
  : why === "not supported" ? CB_ERROR_TEXT.off_platform : "That isn't a link.";

/** Wire a cbRowsHtml block. Delegated listeners, so rows added later need no
    wiring of their own. Returns { paint, parsed, reset, values, setValues }. */
function cbWireRows(rowsEl, { existing = () => new Set(), onChange = () => {} } = {}) {
  const list = rowsEl.querySelector(".cb-row-list");
  const max = Math.max(1, Number(rowsEl.dataset.max) || CB_MAX_PASTE);
  const start = Number(rowsEl.dataset.start) || 1;
  const addBtn = rowsEl.querySelector(".cb-row-add");
  const cap = rowsEl.querySelector(".cb-row-cap");
  const msg = rowsEl.querySelector(".cb-msg");
  const rows = () => [...list.querySelectorAll(".cb-row")];
  const inputOf = (row) => row?.querySelector(".cb-row-input");

  const paint = () => {
    const rs = rows();
    rs.forEach((row, i) => {
      const n = start + i;
      row.querySelector(".cb-row-lbl").textContent = `Video ${n}`;
      const del = row.querySelector(".cb-row-del");
      del.setAttribute("aria-label", `Remove video ${n}`);
      del.title = `Remove video ${n}`;
      del.hidden = rs.length === 1;
      row.querySelector(".cb-keep-box")?.setAttribute("aria-label", `Keep video ${n} exactly — no rewrite`);
    });
    const parsed = cbRowsParse(rowsEl, existing());
    for (const { input, r } of parsed) {
      const badge = input.parentElement.querySelector(".cb-row-badge");
      if (!r) { badge.textContent = ""; badge.title = ""; badge.className = "bp-plat cb-row-badge"; continue; }
      const text = r.ok ? r.plat : r.why === "youtube" ? "YouTube isn't supported yet" : r.why;
      badge.textContent = text;
      badge.title = text;
      badge.className = "bp-plat cb-row-badge on " + (r.ok ? "good" : r.why === "duplicate" ? "dup" : "bad");
    }
    const full = rs.length >= max;
    addBtn.disabled = full;
    cap.textContent = !full ? ""
      : max >= CB_MAX_PASTE ? `${CB_MAX_PASTE} videos is the limit per batch`
      : `The campaign holds ${CB_MAX_FORMATS} formats — room for ${max} more`;
    onChange(parsed);
  };

  const insertAfter = (row, value = "") => {
    if (rows().length >= max) return null;
    const tpl = document.createElement("template");
    tpl.innerHTML = cbRowHtml().trim();
    const nr = tpl.content.firstElementChild;
    inputOf(nr).value = value;
    if (row) row.after(nr); else list.appendChild(nr);
    return nr;
  };
  const focusEnd = (input) => { input.focus(); const n = input.value.length; try { input.setSelectionRange(n, n); } catch {} };

  // Several links in one input: the first stays here, the rest fill new rows
  // directly below, up to the cap. Says so when some did not fit.
  const spread = (input, tokens) => {
    input.value = tokens[0];
    let row = input.closest(".cb-row");
    const keep = !!input.closest(".cb-row")?.querySelector(".cb-keep-box")?.checked;
    let last = input, added = 1, dropped = 0;
    for (let k = 1; k < tokens.length; k++) {
      const nr = insertAfter(row, tokens[k]);
      if (!nr) { dropped = tokens.length - k; break; }
      const kb = nr.querySelector(".cb-keep-box"); if (kb) kb.checked = keep;
      row = nr; last = inputOf(nr); added++;
    }
    paint();
    focusEnd(last);
    if (dropped) {
      cbMsg(msg, `Only ${max} videos fit here — ${cbPlural(dropped, "link wasn't", "links weren't")} added.`, "bad", true);
    } else {
      cbMsg(msg, `Pasted ${added} links into ${added} rows.`, "good");
    }
  };

  list.addEventListener("paste", (e) => {
    const input = e.target.closest(".cb-row-input");
    if (!input) return;
    const text = e.clipboardData?.getData("text") || "";
    const a = input.selectionStart ?? input.value.length, b = input.selectionEnd ?? a;
    const tokens = cbParseLinks(input.value.slice(0, a) + text + input.value.slice(b)).map((t) => t.raw);
    if (tokens.length <= 1) return;           // one link: the normal paste
    e.preventDefault();
    spread(input, tokens);
  });
  list.addEventListener("input", (e) => {
    const input = e.target.closest(".cb-row-input");
    if (!input) return;
    const tokens = cbParseLinks(input.value).map((t) => t.raw);
    if (tokens.length > 1) { spread(input, tokens); return; }   // drag-drop, autofill
    paint();
  });
  list.addEventListener("keydown", (e) => {
    const input = e.target.closest(".cb-row-input");
    if (!input || e.key !== "Enter") return;
    e.preventDefault();                       // never submits the form from a row
    if (!input.value.trim() || rows().length >= max) return;
    const nr = insertAfter(input.closest(".cb-row"));
    paint();
    inputOf(nr).focus();
  });
  list.addEventListener("click", (e) => {
    const del = e.target.closest(".cb-row-del");
    if (!del) return;
    const row = del.closest(".cb-row");
    if (rows().length <= 1) return;
    const next = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    if (msg) msg.className = "bp-msg cb-msg";   // an "only 10 fit" note is stale now
    paint();
    focusEnd(inputOf(next));
  });
  addBtn.addEventListener("click", () => {
    const nr = insertAfter(rows().at(-1));
    if (!nr) return;
    paint();
    inputOf(nr).focus();
  });

  const setValues = (values) => {
    list.innerHTML = "";
    const vs = (values || []).slice(0, max);
    (vs.length ? vs : [""]).forEach((v) => { const nr = insertAfter(null, typeof v === "string" ? v : v.v); const kb = nr?.querySelector(".cb-keep-box"); if (kb && v && v.k) kb.checked = true; });
    paint();
  };
  return {
    paint,
    parsed: () => cbRowsParse(rowsEl, existing()),
    values: () => rows().map((r) => ({ v: inputOf(r).value, k: !!r.querySelector(".cb-keep-box")?.checked })),
    setValues,
    reset: () => { setValues([]); if (msg) msg.className = "bp-msg cb-msg"; },
  };
}

// ---------- Step 10: brand context form ----------

/** The brand context form, shared by the client page (Edit brand), the new
    campaign composer, and a campaign's agency-only block. Labels are written
    in normal case; the house style lowercases them in CSS. Typed values are
    content and keep their casing (inputs/textareas are on the exclusion list). */
function brandFormHtml(bc, prefix) {
  const niches = [...new Set(ALL.map((r) => r.niche_category).filter(Boolean))].sort();
  const audiences = [...new Set(ALL.map((r) => r.target_audience).filter(Boolean))].sort();
  const fid = (k) => `${prefix}-${k}`;
  /* TYPE ANYTHING (owner, 2026-09-22: "make all of these typeable, no need for dropdown options").
     Niche and target audience were the only two <select>s here, so a client whose niche the database
     has never seen could not be written down. They are text boxes now, with the database's own values
     offered as suggestions — a <datalist> suggests without restricting, and the picked-video shelf
     still filters by exact niche name, so choosing a suggested one keeps that filter working. */
  const listed = (k, label, val, list, ph) => `
    <label class="ce-field"><span class="lbl">${label}</span>
      <input type="text" id="${fid(k)}" data-bf="${k}" value="${escapeHtml(val || "")}"
        list="${fid(k)}-opts" placeholder="${escapeHtml(ph)}" autocomplete="off">
      <datalist id="${fid(k)}-opts">${list.map((v) => `<option value="${escapeHtml(v)}"></option>`).join("")}</datalist></label>`;
  const input = (k, label, val, ph = "", wide = false) => `
    <label class="ce-field${wide ? " ce-wide" : ""}"><span class="lbl">${label}</span>
      <input type="text" id="${fid(k)}" data-bf="${k}" value="${escapeHtml(val || "")}"
        placeholder="${escapeHtml(ph)}" autocomplete="off"></label>`;
  const area = (k, label, val, ph = "") => `
    <label class="ce-field ce-wide"><span class="lbl">${label}</span>
      <textarea class="grow" rows="2" id="${fid(k)}" data-bf="${k}"
        placeholder="${escapeHtml(ph)}">${escapeHtml(val || "")}</textarea></label>`;
  return `<div class="ce-grid cb-brand-form">
    ${input("name", "Brand / product name", bc.name, "e.g. Cloey")}
    ${listed("niche", "Niche", bc.niche, niches, "e.g. fashion & beauty")}
    ${area("description", "Brand description", bc.description, "What it is, in a sentence or two")}
    ${input("product", "Product / app", bc.product)}
    ${listed("audience", "Target audience", bc.audience, audiences, "who it's for")}
    ${area("audienceNotes", "Who it's for, in plain words", bc.audienceNotes)}
    ${area("painPoints", "Main pain points", bc.painPoints)}
    ${input("features", "Key features (comma-separated, up to 8)", (bc.features || []).join(", "), "", true)}
    ${area("valueProps", "Value propositions", bc.valueProps)}
    ${area("tone", "Brand tone and language", bc.tone)}
    ${input("site", "Website / app link", bc.site, "https://")}
    ${area("notes", "Previous campaign notes / brand instructions", bc.notes)}
    <details class="ce-wide cb-more"${bc.habits || bc.goals ? " open" : ""}>
      <summary>Daily habits and deep goals</summary>
      <div class="ce-grid cb-more-grid">
        ${area("habits", "Daily habits", bc.habits)}
        ${area("goals", "Deep goals", bc.goals)}
      </div>
    </details>
  </div>`;
}

/** Read a brandFormHtml form back into a brand_context, on top of `base` so
    keys the form does not edit (company) survive. */
function readBrandForm(root, base = {}) {
  const val = (k) => (root.querySelector(`[data-bf="${k}"]`)?.value || "").trim();
  return {
    ...base,
    name: val("name"), niche: val("niche"), description: val("description"), product: val("product"),
    audience: val("audience"), audienceNotes: val("audienceNotes"), painPoints: val("painPoints"),
    features: val("features").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 8),
    valueProps: val("valueProps"), tone: val("tone"), site: val("site"),
    notes: val("notes"), habits: val("habits"), goals: val("goals"),
  };
}

/** MERGE a brand context into a client record (never replace its ctx). */
function cbApplyBrandToClient(c, bc) {
  const patch = brandContextToClientPatch(bc);
  c.ctx = { ...(c.ctx || {}), ...patch.ctx };
  c.niche = patch.niche;
}

function clientBrandBoxHtml(client) {
  return `<div class="client-details cb-brand-box" id="cl-brand-box" hidden>
    <div class="cb-block-head"><span class="cb-block-title">Brand context</span>
      <span class="lbl">used when campaign briefs are written</span></div>
    ${brandFormHtml(brandContextFromClient(client), "clb")}
    <div class="bp-actions">
      <button type="button" class="btn" id="cl-brand-save">Save brand</button>
      <button type="button" class="ghost" id="cl-brand-cancel">Cancel</button>
    </div>
  </div>`;
}

function bindClientBrand(host, client) {
  const btn = document.getElementById("cl-brand");
  const box = document.getElementById("cl-brand-box");
  if (!btn || !box) return;
  const setOpen = (open) => {
    box.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    if (open) {
      box.querySelectorAll("textarea.grow").forEach(cbGrow);
      box.querySelector('[data-bf="name"]')?.focus();
    }
  };
  // Cancel discards: the form is rebuilt from the stored client, in place, so
  // nothing else on the page (a half-pasted composer) is repainted.
  const cancel = () => {
    box.querySelector(".cb-brand-form").outerHTML = brandFormHtml(brandContextFromClient(client), "clb");
    cbWireGrow(box);
    setOpen(false);
    btn.focus();
  };
  cbWireGrow(box);
  btn.addEventListener("click", () => (box.hidden ? setOpen(true) : cancel()));
  document.getElementById("cl-brand-cancel").addEventListener("click", cancel);
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); cancel(); } });
  document.getElementById("cl-brand-save").addEventListener("click", () => {
    const list = loadClients();
    const c = list.find((x) => x.id === client.id);
    if (!c) return;
    cbApplyBrandToClient(c, readBrandForm(box.querySelector(".cb-brand-form"), brandContextFromClient(c)));
    persistClients(list);
    renderBriefsKeepScroll();
    const again = document.getElementById("cl-brand");
    if (again) {
      again.textContent = "Saved ✓";
      again.focus();
      setTimeout(() => { if (again.isConnected) again.textContent = "Edit brand"; }, 1500);
    }
  });
}

// ---------- Step 11: campaign list + new campaign composer ----------

/* ONE BRIEFS LIST (owner, 2026-09-14). The client page's "Briefs" section
   holds both kinds, newest first, in the same card: the picked-video briefs
   stored on the client record, and campaign briefs from lynxr_campaigns. The
   campaign half is fetched; if that fails (tables not installed, no access,
   offline) the record's briefs still render and one quiet line says why. */

const cbTime = (iso) => new Date(iso || 0).getTime() || 0;

function cbBriefItems(client) {
  const old = client.briefs || [];
  const items = old.map((b, i) => ({ kind: "brief", id: b.id, at: b.createdAt, no: old.length - i, b }));
  for (const r of CB_LISTS.get(client.id)?.rows || []) items.push({ kind: "campaign", id: r.id, at: r.created_at, r });
  return items.sort((x, y) => cbTime(y.at) - cbTime(x.at));
}

/** "Brief N" for a new campaign brief whose name was left empty. */
const cbNextBriefName = (client) => `Brief ${cbBriefItems(client).length + 1}`;

/** The Clients-list brief count for one client — legacy briefs plus campaign
    briefs, the same total cbBriefItems(client).length gives on that client's
    own page. Prefers CB_LISTS (freshest: it's what the client page itself
    shows) and falls back to the all-clients CB_COUNTS map. null means "not
    known yet" — the list must never render that as "0 briefs". */
function cbClientBriefCount(c) {
  const legacy = (c.briefs || []).length;
  const listed = CB_LISTS.get(c.id);
  const campaigns = Array.isArray(listed?.rows)
    ? listed.rows.length
    : (CB_COUNTS.map ? (CB_COUNTS.map.get(c.id) || 0) : null);
  return campaigns === null ? null : legacy + campaigns;
}

/** " · N briefs" for a known count, "" (nothing) when the count isn't known yet. */
function cbClientCountText(c) {
  const n = cbClientBriefCount(c);
  return n === null ? "" : ` · ${n} brief${n === 1 ? "" : "s"}`;
}

function cbBriefListHtml(client) {
  const entry = CB_LISTS.get(client.id);
  const items = cbBriefItems(client);
  let quiet = "";
  if (!entry) quiet = `<p class="note cb-list-note">Loading campaign briefs…</p>`;
  else if (entry.error === "missing") quiet = `<p class="note cb-list-note">Campaign briefs aren't installed yet — run <code>supabase/campaigns.sql</code> in the Supabase SQL editor.</p>`;
  else if (entry.error === "denied") quiet = `<p class="note cb-list-note">This account can't read campaign briefs.</p>`;
  else if (entry.error) quiet = `<p class="note cb-list-note">Couldn't load campaign briefs. <button type="button" class="ghost cb-small" id="cb-list-retry">Try again</button></p>`;
  if (!items.length) {
    if (!entry) return quiet;
    return `<div class="empty">${emptyMark("idle")}<p><strong>No briefs yet.</strong></p>
      <p>${CM_MODE ? "Create a new brief: paste links to the example videos you found, or write the script from scratch."
        : "Hit New brief to paste 1–10 inspiration links — each video becomes a production format — or to write a script from scratch."}</p></div>${quiet}`;
  }
  const trash = (what) => `<button type="button" class="ghost danger icon-only br-del"
      aria-label="Delete this ${what}" title="Delete this ${what}">${TRASH_SVG}</button>`;
  const latest = (i) => i === 0 ? ` <span class="pill">latest</span>` : "";
  return `<div class="brief-stack">` + items.map((it, i) => {
    const date = escapeHtml(String(it.at || "").slice(0, 10));
    if (it.kind === "brief") {
      return `<article class="bcard opens" data-kind="brief" data-id="${escapeHtml(it.id)}"
          role="button" tabindex="0" aria-label="Open brief ${it.no}">
        <div class="bcard-main">
          <div class="bcard-title">Brief ${it.no}${latest(i)}</div>
          <div class="lbl">${date} · ${it.b.items.length} scripts</div>
        </div>${trash("brief")}
      </article>`;
    }
    const c = it.r.counts;
    const name = it.r.name || "Untitled brief";
    return `<article class="bcard opens" data-kind="campaign" data-id="${escapeHtml(it.id)}"
        role="button" tabindex="0" aria-label="Open campaign brief ${escapeHtml(name)}">
      <div class="bcard-main">
        <div class="bcard-title"><span class="cb-name">${escapeHtml(name)}</span>${latest(i)}</div>
        <div class="lbl cb-meta"><span>${date} · ${cbPlural(c.total, "format", "formats")}${c.working ? ` · ${c.ready} of ${c.total} ready` : ""}</span>
          ${c.failed ? `<span class="chip bad">${c.failed} failed</span>` : ""}</div>
      </div>${cbCanDelete(it.r) ? trash("campaign brief") : ""}
    </article>`;
  }).join("") + `</div>${quiet}`;
}

function briefsSectionHtml(client) {
  const picks = CM_MODE ? 0 : SUGGEST_PICKS.size;   // CM and manager mode never carry suggested-video picks
  const nextName = cbNextBriefName(client);
  const head = `<div class="sec-head">
      <h2>Briefs <span class="pill" id="cl-brief-count">${cbBriefItems(client).length}</span></h2>
      <span class="cb-sec-actions">
        ${/* The picked-video brief builder stays reachable, but only where it
              ever made sense: after videos are ticked in Suggestions. The + is
              the campaign composer now (owner, 2026-09-14). */""}
        ${picks
          ? `<button type="button" class="btn sec-cta" id="cl-nextbrief">${picks} pick${picks === 1 ? "" : "s"} → brief ${client.briefs.length + 1}</button>`
          : `<span id="cl-nextbrief" hidden></span>`}
        ${/* #cb-new (New brief) moved to the client page head, 2026-09-28 — renderClientPage. */""}
      </span>
    </div>`;
  /* CM mode (plan ~/.claude/plans/lynxr-cm-portal.md): no "save to the client's profile" (a CM never writes
     lynxr_clients), and the composer comes before the "Briefs" heading, right under renderCmClientPage's big button. */
  const form = `<form class="client-details cb-compose" id="cb-compose" novalidate hidden>
      <div class="ce-grid">
        <label class="ce-field ce-wide"><span class="lbl">Brief name</span>
          <input type="text" id="cb-name" value="" placeholder="${escapeHtml(nextName)}" autocomplete="off"></label>
        <label class="ce-field ce-wide"><span class="lbl">Campaign instructions — shown to creators at the top of the brief</span>
          <textarea class="grow" rows="3" id="cb-instructions"
            placeholder="e.g. Film in natural light. No competitor logos on screen."></textarea></label>
        <div class="ce-field ce-wide" role="group" aria-labelledby="cb-links-h">
          <span class="lbl" id="cb-links-h">Inspiration videos — one link per row, 5–10 works best</span>
          ${cbRowsHtml("compose", 1, CB_MAX_PASTE)}
        </div>
      </div>
      <p class="cb-link-count" id="cb-link-count" role="status" aria-live="polite"></p>
      <details class="cb-more cb-compose-brand">
        <summary>Brand context for this brief</summary>
        ${brandFormHtml(brandContextFromClient(client), "cbc")}
        ${CM_MODE ? "" : `<label class="cb-check"><input type="checkbox" id="cb-save-brand">
          <span>Also save these to <span class="cb-name">${escapeHtml(client.company)}</span>'s profile</span></label>`}
      </details>
      <div class="bp-actions">
        <button type="submit" class="btn" id="cb-go" disabled>Generate 0 formats</button>
        <button type="button" class="ghost" id="cb-go-write">Write from scratch</button>
        <button type="button" class="ghost" id="cb-cancel">Cancel</button>
      </div>
      <p class="bp-msg cb-msg" id="cb-compose-msg" role="status" aria-live="polite"></p>
    </form>`;
  return `<div class="section cb-briefs" id="cb-box">
    ${CM_MODE ? form + head : head + form}
    <p class="bp-msg cb-msg" id="cb-msg" role="status" aria-live="polite"></p>
    <div id="cl-brief-list">${cbBriefListHtml(client)}</div>
  </div>`;
}

/** The count line and the Generate button, both driven by the link rows. */
function cbPaintComposer(parsed) {
  const count = document.getElementById("cb-link-count");
  const go = document.getElementById("cb-go");
  if (!count || !go) return;
  const { ready, skipped } = cbRowsCount(parsed);
  const n = Math.min(ready, CB_MAX_PASTE);
  const bits = [];
  if (ready || skipped) bits.push(`${cbPlural(ready, "link", "links")} ready` + (skipped ? ` · ${skipped} skipped` : ""));
  if (ready > 0 && ready < 5) bits.push("5–10 works best");
  count.textContent = bits.join(" · ");
  go.disabled = n === 0;
  go.textContent = `Generate ${cbPlural(n, "format", "formats")}`;
}

function cbScheduleList(clientId) {
  clearTimeout(CB_LIST_T);
  const entry = CB_LISTS.get(clientId);
  if (!entry?.rows?.some((r) => r.counts.working > 0)) return;
  const again = () => {
    if (CAMPAIGN_VIEW || BRIEF_VIEW || CLIENT_VIEW?.id !== clientId || !document.getElementById("cl-brief-list")) return;
    if (document.hidden || document.querySelector("#cl-brief-list .br-del.armed")) { CB_LIST_T = setTimeout(again, 30000); return; }
    cbRefreshList(clientId);
  };
  CB_LIST_T = setTimeout(again, 30000);
}

async function cbRefreshList(clientId) {
  if (CB_LIST_BUSY.has(clientId)) return;
  CB_LIST_BUSY.add(clientId);
  try { await cbListCampaigns(clientId); }
  catch (ex) { CB_LISTS.set(clientId, { rows: null, error: cbError(ex), at: Date.now() }); }
  finally { CB_LIST_BUSY.delete(clientId); }
  cbPaintList(clientId);
}

/** Repaint ONLY the briefs list, its count and the composer's "Brief N"
    placeholder — never the whole client page, which would wipe a half-filled
    composer or brand form. */
function cbPaintList(clientId) {
  if (CAMPAIGN_VIEW || BRIEF_VIEW || CLIENT_VIEW?.id !== clientId) return;
  const box = document.getElementById("cl-brief-list");
  const client = loadClients().find((c) => c.id === clientId);
  if (!box || !client) return;
  const focused = document.activeElement?.closest?.("#cl-brief-list .bcard")?.dataset.id;
  box.innerHTML = cbBriefListHtml(client);
  const pill = document.getElementById("cl-brief-count");
  if (pill) pill.textContent = String(cbBriefItems(client).length);
  const name = document.getElementById("cb-name");
  if (name) name.placeholder = cbNextBriefName(client);
  cbBindList(clientId);
  if (focused) [...box.querySelectorAll(".bcard")].find((c) => c.dataset.id === focused)?.focus();
  cbScheduleList(clientId);
}

function cbBindList(clientId) {
  const box = document.getElementById("cl-brief-list");
  if (!box) return;
  const msg = () => document.getElementById("cb-msg");
  box.querySelectorAll(".bcard[data-kind]").forEach((card) => {
    const id = card.dataset.id;
    const del = card.querySelector(".br-del");
    if (card.dataset.kind === "brief") {
      openOnCard(card, () => { BRIEF_VIEW = { id, expanded: null }; CAMPAIGN_VIEW = null; renderBriefs(); });
      armDelete(del, "Delete", () => {
        const fresh = loadClients();
        const c = fresh.find((x) => x.id === clientId);
        if (!c) return;
        c.briefs = c.briefs.filter((b) => b.id !== id);
        persistClients(fresh);
        cbPaintList(clientId);
        refreshNextBriefBtn(c);
        cbMsg(msg(), "Brief deleted.", "good");
      });
      return;
    }
    openOnCard(card, () => {
      CAMPAIGN_VIEW = { id }; BRIEF_VIEW = null;
      renderBriefs();
      window.scrollTo({ top: 0 });
    });
    if (del) armDelete(del, "Delete", async () => {   // a CM's card has no trash on briefs they did not make
      try {
        await cbDeleteCampaign(id);
        CB_CACHE.delete(id);
        const e = CB_LISTS.get(clientId);
        if (e?.rows) e.rows = e.rows.filter((r) => r.id !== id);
        cbPaintList(clientId);
        cbMsg(msg(), "Campaign brief deleted.", "good");
      } catch (ex) {
        cbPaintList(clientId);
        cbMsg(msg(), cbErrorSentence(ex, "delete"), "bad", true);
      }
    });
  });
  document.getElementById("cb-list-retry")?.addEventListener("click", () => cbRefreshList(clientId));
}

function bindBriefsSection(host, client) {
  const form = document.getElementById("cb-compose");
  const plus = document.getElementById("cb-new");
  const rowsEl = form?.querySelector('[data-rows="compose"]');
  if (!form || !plus || !rowsEl) return;
  const cmsg = () => document.getElementById("cb-compose-msg");
  const ctl = cbWireRows(rowsEl, { onChange: cbPaintComposer });
  ctl.paint();
  const firstRow = () => rowsEl.querySelector(".cb-row-input");
  const setOpen = (open) => {
    form.hidden = !open;
    plus.setAttribute("aria-expanded", String(open));
    if (!open) return;
    form.querySelectorAll("textarea.grow").forEach(cbGrow);
    firstRow()?.focus();
    // Not installed: say so where it matters — at the moment of creating.
    if (CB_LISTS.get(client.id)?.error === "missing") {
      cbMsg(cmsg(), "Campaign briefs aren't installed yet — run supabase/campaigns.sql in the Supabase SQL editor.", "bad", true);
    }
  };
  plus.addEventListener("click", () => setOpen(form.hidden));
  const picksBtn = document.getElementById("cl-nextbrief");
  if (picksBtn?.tagName === "BUTTON") picksBtn.addEventListener("click", () => startNextWeekBrief(client));
  cbWireGrow(form);
  // Cancel discards everything typed; Escape only hides the form.
  document.getElementById("cb-cancel").addEventListener("click", () => {
    form.reset();
    ctl.reset();
    form.querySelectorAll("textarea.grow").forEach(cbGrow);
    const m = cmsg();
    if (m) m.className = "bp-msg cb-msg";
    setOpen(false);
    plus.focus();
  });
  form.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); setOpen(false); plus.focus(); }
  });
  /* Generate (submit) makes the brief from the pasted links. "Write from scratch" (owner, 2026-10-13) makes it with
     whichever links are ready, none at all being fine, and opens it on the writer (cbWireWrite). */
  const create = async (write) => {
    const go = document.getElementById(write ? "cb-go-write" : "cb-go");
    const parsed = ctl.parsed();
    const items = parsed.filter((p) => p.r?.ok).slice(0, CB_MAX_PASTE).map((p) => ({ url: p.r.url, mode: p.keep ? "verbatim" : "adapt" }));
    if (!items.length && !write) {
      const bad = parsed.find((p) => p.r);
      cbMsg(cmsg(), bad ? cbWhySentence(bad.r.why) : "Paste at least one TikTok or Instagram video link.", "bad", true);
      (bad?.input || firstRow())?.focus();
      return;
    }
    const nameEl = document.getElementById("cb-name");
    const name = nameEl.value.trim() || cbNextBriefName(client);
    const brandContext = readBrandForm(form.querySelector(".cb-brand-form"), brandContextFromClient(client));
    const face = go.textContent;
    go.disabled = true;
    go.textContent = "Creating…";
    if (items.some((it) => it.mode === "verbatim")) {
      const ready = await cbColsReady();
      if (ready !== "yes") {
        cbMsg(cmsg(), cbColsSentence(ready), "bad", true);
        go.disabled = false; go.textContent = face;
        return;
      }
    }
    try {
      const id = await cbCreateCampaign({
        clientId: client.id, name, instructions: document.getElementById("cb-instructions").value.trim(),
        brandContext, items,
      });
      if (document.getElementById("cb-save-brand")?.checked) {
        const list = loadClients();
        const c = list.find((x) => x.id === client.id);
        if (c) { cbApplyBrandToClient(c, brandContext); persistClients(list); }
      }
      CB_LISTS.delete(client.id);
      form.reset();
      ctl.reset();                      // releases the live-sync guard
      if (write) {
        // Open straight onto the writer, focused. Load the brief and its "sent to" list first, as cbCopyToNewBrief
        // does: either finishing after the first paint would repaint the page and take the focus away.
        CB_ADD_MODE.set(id, "write");
        CB_WRITE_FOCUS = id;
        await cbLoadCampaign(id).catch(() => {});
        await agEnsureSent("campaign", id);
      }
      CAMPAIGN_VIEW = { id }; BRIEF_VIEW = null;
      renderBriefs();
      if (!write) window.scrollTo({ top: 0 });
    } catch (ex) {
      cbMsg(cmsg(), cbErrorSentence(ex, "create"), "bad", true);
      go.disabled = false;
      go.textContent = face;
    }
  };
  form.addEventListener("submit", (e) => { e.preventDefault(); create(false); });
  document.getElementById("cb-go-write")?.addEventListener("click", () => create(true));

  cbBindList(client.id);
  const entry = CB_LISTS.get(client.id);
  // Re-renders of this page are frequent (blueprints, suggestions); refetch
  // only when the list is missing or older than 15s.
  if (!entry || Date.now() - (entry.at || 0) > 15000) cbRefreshList(client.id);
  else cbScheduleList(client.id);
}

// ---------- Step 12: the campaign view ----------

const cbSorted = (rec) => [...rec.formats].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
const cbShortUrl = (u) => String(u || "").replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

function cbCrumbsHtml(client, here) {
  // CM and manager mode: no first crumb at all with one client (their home IS that client's page).
  const first = CM_MODE && CM_CLIENTS.length <= 1 ? ""
    : `<button type="button" class="crumb-link" id="cv-clients">Clients</button>
    <span class="crumb-sep">›</span>`;
  return `<nav class="crumbs" aria-label="Breadcrumb">
    ${first}
    <button type="button" class="crumb-link" id="cv-back">${escapeHtml(client.company)}</button>
    <span class="crumb-sep">›</span>
    <span class="crumb-here cb-name">${escapeHtml(here)}</span>
  </nav>`;
}
function cbBindCrumbs() {
  document.getElementById("cv-clients")?.addEventListener("click", () => {
    CLIENT_VIEW = null; BRIEF_VIEW = null; CAMPAIGN_VIEW = null; renderBriefs();
  });
  document.getElementById("cv-back")?.addEventListener("click", () => {
    CAMPAIGN_VIEW = null; BRIEF_VIEW = null; renderBriefs();
  });
}

function cbMediaHtml(f, cls = "cd-player-col cb-media") {
  const href = f.source_url ? safeUrl(f.source_url) : "";
  const plat = platformOf(f.source_url || "") || (f.platform ? String(f.platform) : "video");
  const cover = f.cover ? safeUrl(f.cover) : "";
  const wrap = (cls, inner) => href
    ? `<a class="${cls}" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" aria-label="Open the original video">${inner}</a>`
    : `<span class="${cls}">${inner}</span>`;
  let frame;
  if (f.clip && safeUrl(f.clip)) {
    frame = `<video class="cb-clip" controls preload="metadata" playsinline src="${escapeHtml(safeUrl(f.clip))}"${cover ? ` poster="${escapeHtml(cover)}"` : ""}></video>`;
  } else if (cover) {
    frame = wrap("cb-cover", `<img src="${escapeHtml(cover)}" alt="" loading="lazy">`);
  } else {
    frame = wrap("cb-ph", `<span>${escapeHtml(plat)}</span>`);
  }
  const dur = Number(f.duration) > 0 ? `${Math.round(Number(f.duration))}s` : "";
  return `<div class="${cls}">
    ${frame}
    ${href ? `<a class="cb-open" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">open original ↗</a>` : ""}
    <div class="lbl">${escapeHtml(plat)}${dur ? " · " + dur : ""}</div>
  </div>`;
}

/** "The original": the format's own clip in lynxr's native <video> (cbMediaHtml: clip with the cover as
    poster, else the cover linked to the post, else a labelled link). One builder for the finished card and
    the editor, so the two cannot drift. */
function cbOriginalHtml(f, extra = "") {
  return `<details class="bp-item ref-panel ag-original${extra}" open>
      <summary><span class="bp-caret" aria-hidden="true">▸</span><span class="bp-name">The original</span></summary>
      <div class="bp-body">${cbMediaHtml(f, "ref-dock cb-dock")}</div>
    </details>`;
}
/** The editor in the same split as the finished card (owner's cofounder, 2026-10-04: "have the video demo
    there as well … to compare it to the original"): side by side from 821px (CSS), stacked with the
    original first on phones. */
function cbEditSplitHtml(f) {
  const scratch = cbIsScratch(f);                  // written from scratch: no original to compare with
  return `<div class="ref-split cb-split cb-ed-split${scratch ? " cb-solo" : ""}">
      <div class="ref-main cb-ed-main">${cbEditorHtml(cbEdView(f), !!f.edited)}</div>
      ${scratch ? "" : cbOriginalHtml(f, " cb-ed-original")}
    </div>`;
}

function cbDetailHtml(f) {
  const v = cbView(f);
  const scratch = cbIsScratch(f);                  // no original: the script takes the whole width
  const sec = (label, inner) => inner ? `<div class="cb-sec"><div class="bp-heading">${label}</div>${inner}</div>` : "";
  const needs = cbNeedsAll(f);
  const setup = [["setting", v.setting], ["lighting", v.lighting], ["framing", v.framing], ["audio", v.audio]]
    .filter(([, x]) => x);
  const timed = (v.beats || []).some((b) => b.t);
  const spoken = (v.beats || []).some((b) => b.say);
  // Each line edits in place (cbBindCard); the beats are fields already, so nothing is parsed.
  const notes = cbNotesView(f);                  // a note on a beat draws under its lines (plan agency-beat-notes)
  const beats = (v.beats || []).map((b, i) => agBeatHtml(b.t || "",
    [["SAY", "say", b.say], ["DO", "do", b.do], ["ON SCREEN", "onscreen", b.show]], spoken, timed,
    { ag: "cb", id: f.id, mode: "fields", i }, cbOrigOf(b, f), cbBeatNoteHtml(notes[i], i, f.campaign_id))).join("");
  const why = [f.analysis?.format?.why_it_works, f.analysis?.production?.hook_mechanism,
    f.analysis?.production?.repeatable_because].filter(Boolean);
  const internal = (v.strategy_note || f.internal_note || why.length) ? `
    <div class="cb-internal">
      <div class="bp-heading cb-agency-lbl">Agency only — never exported</div>
      ${v.strategy_note ? `<div class="cb-sec"><div class="bp-heading">Strategy note</div><p>${escapeHtml(v.strategy_note)}</p></div>` : ""}
      ${f.internal_note ? `<div class="cb-sec"><div class="bp-heading">Internal note</div><p>${escapeHtml(f.internal_note)}</p></div>` : ""}
      ${why.length ? `<div class="cb-sec"><div class="bp-heading">Why the original works</div>${why.map((w) => `<p>${escapeHtml(w)}</p>`).join("")}</div>` : ""}
    </div>` : "";
  // Hook, caption, the four setup values and the creator note edit in place too, into edited.<field> (cbBindCard's writeTop saves any field it is handed). Needs and the title stay pencil-only.
  const top = { ag: "cb", id: f.id };
  // AGENCY SCRIPT LOOK (2026-09-15): the creator's hook card, beat cards and split.
  return `<div class="ref-split cb-split${scratch ? " cb-solo" : ""}">
    <div class="ref-main cd-info cb-info">
      ${v.hook ? `<div class="bp-hook"><span class="bp-hook-lbl">Hook</span>${agTopHtml(v.hook, "hook", top, { quoted: true })}</div>` : ""}
      ${sec("Needs", needs.length ? `<ul class="cb-needs">${needs.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>` : "")}
      ${sec("Setup", setup.length ? `<div class="cb-setup">${setup.map(([l, x]) =>
        `<div class="cb-setup-row"><span class="cb-setup-lbl">${l}</span><span class="cb-setup-val">${agTopHtml(x, l, top)}</span></div>`).join("")}</div>` : "")}
      ${sec("Script", agBeatsHtml(beats, timed))}
      ${sec("Post caption", v.caption ? `<p class="cb-note">${agTopHtml(v.caption, "caption", top)}</p>` : "")}
      ${sec("Creator note", v.creator_note ? `<p class="cb-note">${agTopHtml(v.creator_note, "creator_note", top, { label: "creator note", multiline: true, cls: "ag-caption" })}</p>` : "")}
      ${internal}
    </div>
    ${scratch ? "" : cbOriginalHtml(f)}
  </div>`;
}

function cbBeatFieldHtml(b, i, note = null, scratch = false) {
  const area = (k, label) => `<label class="ce-field"><span class="lbl">${label}</span>
    <textarea class="grow" rows="1" data-bt="${k}">${escapeHtml(b[k] || "")}</textarea></label>`;
  /* "+ add beat here" sits on this beat's top edge and inserts a new beat ABOVE it (owner, 2026-10-04:
     "allow me to add a beat in-between two beats"). With "Add beat" at the end, that covers every gap. */
  return `<fieldset class="cb-beat-field"${note && note.sigs.length ? ` data-sigs="${escapeHtml(JSON.stringify(note.sigs))}"` : ""}>
    <legend class="cb-lbl">Beat <span class="cb-beat-n">${i + 1}</span></legend>
    <button type="button" class="ghost cb-small cb-beat-insert" title="Add a beat here"
      aria-label="Add a beat above beat ${i + 1}">+ add beat here</button>
    <div class="cb-beat-grid">
      <div class="cb-beat-times">
        <label class="ce-field"><span class="lbl">Time</span>
          <input type="text" data-bt="t" value="${escapeHtml(b.t || "")}" placeholder="0-3s" autocomplete="off"></label>
        ${scratch ? "" : `<label class="ce-field"><span class="lbl">Original</span>
          <input type="text" data-bt="orig" value="${escapeHtml(b.orig || "")}" placeholder="8-12s" autocomplete="off"
            title="Where this beat happens in the original video, in its own seconds"></label>
        <button type="button" class="ghost cb-small cb-beat-play"${cbOrigParse(b.orig) ? "" : " disabled"}
          aria-label="Play the original for beat ${i + 1}">${CB_PLAY_SVG}<span>Play</span></button>`}
      </div>
      ${area("say", "Say")}${area("do", "Do")}${area("show", "On screen")}
    </div>
    ${CB_NOTES === true ? cbBeatNoteFieldHtml(note) : ""}
    <button type="button" class="ghost cb-small cb-beat-remove">Remove beat</button>
  </fieldset>`;
}

function cbEditorHtml(f, hasEdits = !!f.edited) {
  const v = cbView(f);
  const notes = cbNotesView(f);
  const scratch = cbIsScratch(f);                  // nothing was generated: one Needs box, no Original, no Revert
  const area = (k, label, val, rows = 2, wide = true, aud = "") => `
    <label class="ce-field${wide ? " ce-wide" : ""}"><span class="lbl">${label}${aud ? ` <span class="cb-aud">(${aud})</span>` : ""}</span>
      <textarea class="grow" rows="${rows}" data-ed="${k}">${escapeHtml(val || "")}</textarea></label>`;
  return `<form class="cb-editor" novalidate>
    <div class="ce-grid">
      ${area("title", "Title", v.title, 1)}
      ${area("hook", "Hook", v.hook)}
      ${CB_COLS === true && !scratch
        ? `${area("staff_needs", "Your needs — one per line", (Array.isArray(f.staff_needs) ? f.staff_needs : []).join("\n"), 2, true, "kept when you regenerate")}
           ${area("needs", "Generated needs — one per line", (v.needs || []).join("\n"), 3, true, "replaced when you regenerate")}`
        : area("needs", "Needs — one per line", (v.needs || []).join("\n"), 3)}
      ${area("setting", "Setting", v.setting, 2, false)}
      ${area("lighting", "Lighting", v.lighting, 2, false)}
      ${area("framing", "Framing", v.framing, 2, false)}
      ${area("audio", "Audio", v.audio, 2, false)}
    </div>
    <div class="cb-lbl">Script beats</div>
    <p class="note cb-beats-hint">${CB_NOTES === true
      ? "Each beat can carry a note for creators: a prompt, caption or link they copy from that beat, and screenshots they see with it. To put any other file on a beat, press Done, then + add file under it."
      : "Notes on beats need one more update: run <code>supabase/beat_notes.sql</code> in the Supabase SQL editor, then reload."}</p>
    <div class="cb-beat-list">${(v.beats || []).map((b, i) => cbBeatFieldHtml(b, i,
      notes[i] && { ...notes[i], imgs: cbNoteImgsLive(f.campaign_id, notes[i].imgs) }, scratch)).join("")}</div>
    <button type="button" class="ghost cb-small cb-beat-add">Add beat</button>
    <div class="ce-grid cb-ed-tail">
      ${area("caption", "Post caption", v.caption)}
      ${area("creator_note", "Creator note", v.creator_note, 2, true, "shown to creators")}
      ${area("strategy_note", "Strategy note", v.strategy_note, 2, true, "agency only")}
      ${area("internal_note", "Internal note", f.internal_note, 2, true, "agency only")}
    </div>
    <div class="bp-actions">
      <button type="submit" class="btn cb-ed-save" title="Changes save as you type. Done closes the editor.">Done</button>
      ${hasEdits && !scratch ? `<button type="button" class="ghost cb-ed-revert" title="Discard the edits and show the generated version">Revert to generated</button>` : ""}
    </div>
  </form>`;
}

function cbReadEditor(form) {
  const val = (k) => (form.querySelector(`[data-ed="${k}"]`)?.value || "").trim();
  const beats = [...form.querySelectorAll(".cb-beat-field")].map((fs) => {
    const g = (k) => (fs.querySelector(`[data-bt="${k}"]`)?.value || "").trim();
    return { t: g("t"), say: g("say"), do: g("do"), show: g("show"), orig: cbOrigCanon(g("orig")) };
  }).filter((b) => b.say || b.do || b.show);
  const own = form.querySelector('[data-ed="staff_needs"]');
  return {
    edited: {
      title: val("title"), hook: val("hook"),
      needs: val("needs").split("\n").map((s) => s.trim()).filter(Boolean),
      setting: val("setting"), lighting: val("lighting"), framing: val("framing"), audio: val("audio"),
      beats, caption: val("caption"),
      creator_note: val("creator_note"), strategy_note: val("strategy_note"),
    },
    internal_note: val("internal_note"),
    ...(own ? { staff_needs: own.value.split("\n").map((s) => s.trim()).filter(Boolean) } : {}),
  };
}

/** One format card. The ONLY markup for a card: the full render and every
    in-place card update (poll, edit, regenerate) both call this, so the two
    paths cannot drift apart. */
function cbCardHtml(f, i, total) {
  const n = i + 1;
  const fid = escapeHtml(f.id);
  const busy = f.status === "queued" || f.status === "running";
  const editing = CB_EDITING.has(f.id);
  const href = f.source_url ? safeUrl(f.source_url) : "";
  const v = cbView(f);
  const hasScript = !!(f.script || f.edited);
  const scratch = cbIsScratch(f);                  // written from scratch: nothing to regenerate from
  const srcLink = href
    ? `<a class="cb-src cb-raw" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(cbShortUrl(f.source_url))}</a>`
    : `<span class="cb-src cb-raw">${escapeHtml(cbShortUrl(f.source_url))}</span>`;
  const ctrls = `<span class="cb-ctrls">
    <button type="button" class="ghost icon-only cb-up" aria-label="Move format ${n} up" title="Move up"${i === 0 || editing ? " disabled" : ""}>${CB_ICON.up}</button>
    <button type="button" class="ghost icon-only cb-down" aria-label="Move format ${n} down" title="Move down"${i === total - 1 || editing ? " disabled" : ""}>${CB_ICON.down}</button>
    ${f.status === "done" && !editing ? `<button type="button" class="ghost icon-only cb-edit" aria-label="Edit format ${n}" title="Edit">${CB_ICON.edit}</button>` : ""}
    ${f.status !== "error" && !scratch ? `<button type="button" class="ghost icon-only cb-regen" aria-label="Regenerate format ${n}" aria-expanded="${CB_REGEN.has(f.id)}"
      title="${busy ? "Already generating" : "Regenerate"}"${busy || editing ? " disabled" : ""}>${CB_ICON.regen}</button>` : ""}
    <button type="button" class="ghost danger icon-only b-del cb-del" aria-label="Delete format ${n}" title="Delete this format">${TRASH_SVG}</button>
  </span>`;

  let head, body = "", extra = "";
  if (f.status === "done") {
    const weak = typeof v.fit === "number" && v.fit < 0.45;
    const blanks = cbSlotCount(v);
    head = `<h3 class="cb-fh"><span class="cb-fnum">${n}.</span> <span class="cb-title">${escapeHtml(v.title || v.hook || "Untitled format")}</span></h3>
      <span class="cb-chips">${scratch ? CB_SCRATCH_CHIP : cbIsExact(f) ? CB_EXACT_CHIP : ""}${f.edited && !scratch ? `<span class="chip">edited</span>` : ""}${weak
        ? `<span class="chip bad" title="${escapeHtml(v.fit_reason || "")}">weak fit<span class="sr-only">: ${escapeHtml(v.fit_reason || "")}</span></span>` : ""}${blanks
        ? `<span class="chip bad" title="Creators film this brief as written — edit these lines">${blanks} blank${blanks === 1 ? "" : "s"} to fill</span>` : ""}${cbSaveHtml(f.id)}</span>`;
    if (f.script_prev && !editing) {
      extra += `<div class="cb-restore-row"><button type="button" class="ghost cb-small cb-restore">Restore previous version</button></div>`;
    }
    body = editing ? cbEditSplitHtml(f) : cbDetailHtml(f);
  } else if (busy) {
    head = `<h3 class="cb-fh"><span class="cb-fnum">${n}.</span> ${hasScript ? `<span class="cb-title">${escapeHtml(v.title || v.hook || "")}</span>` : srcLink}</h3>
      ${cbIsExact(f) ? CB_EXACT_CHIP : ""}<span class="chip cb-state">${loaderMark("writing")}<span>${escapeHtml(cbStateWords(f))}</span></span>`;
    body = `<div class="card-detail cb-detail">${cbMediaHtml(f)}
      <div class="cd-info cb-skel" aria-hidden="true"><i></i><i></i><i></i><i class="short"></i></div></div>`;
  } else {
    head = `<h3 class="cb-fh"><span class="cb-fnum">${n}.</span> ${srcLink}</h3>${cbIsExact(f) ? CB_EXACT_CHIP : ""}<span class="chip bad">failed</span>`;
    body = `<div class="cb-err-body">
      <p class="cb-err-text">${escapeHtml(cbErrorText(f.error_kind, f))}</p>
      ${f.error_detail ? `<details class="cb-err-detail"><summary>details</summary><p class="cb-raw">${escapeHtml(f.error_detail)}</p></details>` : ""}
      <div class="bp-actions">
        ${f.retryable ? `<button type="button" class="ghost cb-retry">Try again</button>` : ""}
        <button type="button" class="ghost cb-replace" aria-expanded="${CB_REPLACE.has(f.id)}">Replace link</button>
      </div>
      ${CB_REPLACE.has(f.id) ? `<form class="composer-row cb-replace-form" novalidate>
          <input type="url" class="cb-replace-input" id="cb-rin-${fid}" placeholder="Paste a TikTok or Instagram link"
            aria-label="Replacement link for format ${n}" autocomplete="off" spellcheck="false">
          <button type="submit" class="composer-send" aria-label="Replace the link">${CB_ICON.send}</button>
        </form>${CB_COLS === true ? cbKeepHtml(f.script_mode === "verbatim") : ""}` : ""}
    </div>`;
  }
  if (CB_REGEN.has(f.id) && f.status === "done") {
    const keepNow = CB_COLS === true && f.script_mode === "verbatim";
    extra += `<div class="cb-regen-row">
      ${CB_COLS === true ? cbKeepHtml(keepNow) : ""}
      <label class="ce-field cb-regen-note"${keepNow ? " hidden" : ""}><span class="lbl">What should change? (optional)</span>
        <textarea class="grow" rows="2" data-regen-note placeholder="e.g. more Gen Z, shorter hook"></textarea></label>
      <div class="bp-actions">
        <button type="button" class="btn cb-regen-go">Regenerate</button>
        <button type="button" class="ghost cb-regen-cancel">Cancel</button>
      </div>
    </div>`;
  }
  return `<article class="fmt-card cb-format cb-${escapeHtml(f.status)}" id="cb-f-${fid}" data-fid="${fid}" tabindex="-1" aria-label="Format ${n}">
    <div class="fmt-head cb-fhead">${head}${ctrls}</div>
    ${extra}${body}
    <p class="bp-msg cb-msg" id="cb-fmsg-${fid}" role="status" aria-live="polite"></p>
  </article>`;
}

function cbRequirementsHtml(campaign, fe) {
  const editing = fe === "instructions";
  return `<section class="cb-block" aria-labelledby="cb-req-h">
    <div class="cb-block-head"><span class="cb-block-title" id="cb-req-h">Campaign requirements</span>
      <span class="lbl">shown to creators</span>
      ${editing ? "" : `<button type="button" class="ghost cb-small cb-field-edit" data-field="instructions">Edit</button>`}</div>
    ${editing ? cbFieldEditorHtml("instructions", campaign.instructions, "Campaign requirements")
      : campaign.instructions ? `<p class="cb-instructions">${escapeHtml(campaign.instructions)}</p>`
      : `<p class="note">No campaign-wide rules. Edit to add some — they print at the top of the brief.</p>`}
  </section>`;
}

function cbFieldEditorHtml(field, value, label) {
  return `<div class="cb-field-editor ce-field" data-field="${field}">
    <textarea class="grow" rows="3" data-fe aria-label="${escapeHtml(label)}">${escapeHtml(value || "")}</textarea>
    <div class="bp-actions">
      <button type="button" class="btn cb-fe-save">Save</button>
      <button type="button" class="ghost cb-fe-cancel">Cancel</button>
    </div>
  </div>`;
}

function cbAgencyHtml(campaign, fe) {
  const bc = campaign.brand_context || {};
  const open = CB_AGENCY_OPEN.has(campaign.id) || fe === "brand" || fe === "internal_notes";
  const rows = [["brand", bc.name], ["company", bc.company], ["niche", bc.niche], ["description", bc.description],
    ["product", bc.product], ["audience", bc.audience], ["who it's for", bc.audienceNotes], ["pain points", bc.painPoints],
    ["features", (bc.features || []).join(", ")], ["value props", bc.valueProps], ["tone", bc.tone],
    ["site", bc.site], ["notes", bc.notes], ["daily habits", bc.habits], ["deep goals", bc.goals]].filter(([, x]) => x);
  return `<details class="cb-agency" id="cb-agency"${open ? " open" : ""}>
    <summary>Agency only — never exported</summary>
    <div class="cb-agency-body">
      <div class="cb-block-head"><span class="cb-block-title">Brand context used</span>
        ${fe === "brand" ? "" : `<button type="button" class="ghost cb-small cb-field-edit" data-field="brand">Edit</button>`}</div>
      ${fe === "brand" ? `<div class="cb-field-editor" data-field="brand">
          ${brandFormHtml(bc, "cbv")}
          <p class="note">Saved brand context applies to formats generated or regenerated from now on — existing formats keep their text.</p>
          <div class="bp-actions">
            <button type="button" class="btn cb-fe-save">Save</button>
            <button type="button" class="ghost cb-fe-cancel">Cancel</button>
          </div>
        </div>`
        : rows.length ? `<div class="cd-facts">${rows.map(([k, x]) =>
            `<div class="sug-drow"><span class="sug-dk">${k}</span><span class="sug-dv cb-bval">${escapeHtml(String(x))}</span></div>`).join("")}</div>`
        : `<p class="note">No brand context was saved with this campaign.</p>`}
      <div class="cb-block-head cb-notes-head"><span class="cb-block-title">Internal notes</span>
        ${fe === "internal_notes" ? "" : `<button type="button" class="ghost cb-small cb-field-edit" data-field="internal_notes">Edit</button>`}</div>
      ${fe === "internal_notes" ? cbFieldEditorHtml("internal_notes", campaign.internal_notes, "Internal notes")
        : campaign.internal_notes ? `<p class="cb-internal cb-internal-text">${escapeHtml(campaign.internal_notes)}</p>`
        : `<p class="note">None.</p>`}
    </div>
  </details>`;
}

/** "Add formats" (owner, 2026-10-13: "dont get rid of the drop an example video, just add this other option too"):
    two tabs, "Paste a video link" (the link rows, unchanged) and "Write from scratch" (cbWriteHtml). The tab shown is
    remembered per brief (CB_ADD_MODE); a brief with an unsent draft opens on the writer. */
function cbAddHtml(formats, id) {
  const room = CB_MAX_FORMATS - formats.length;
  if (room <= 0) {
    return `<p class="note cb-add-box">This campaign holds the maximum of ${CB_MAX_FORMATS} formats. Delete one to add another.</p>`;
  }
  // One batch is at most CB_MAX_PASTE links, and never more than the campaign
  // has room for. Numbering carries on from the formats already here.
  const batch = Math.min(CB_MAX_PASTE, room);
  const write = cbWriteMode(id) === "write";
  return `<form class="cb-add-box" id="cb-add" novalidate>
    <div class="cb-block-head"><span class="cb-block-title" id="cb-add-h">Add formats</span>
      <span class="lbl">up to ${room} more</span></div>
    <div class="cb-add-tabs" role="tablist" aria-labelledby="cb-add-h">
      <button type="button" class="cb-add-tab" role="tab" id="cb-tab-video" data-mode="video" aria-controls="cb-add-video"
        aria-selected="${!write}" tabindex="${write ? -1 : 0}">Paste a video link</button>
      <button type="button" class="cb-add-tab" role="tab" id="cb-tab-write" data-mode="write" aria-controls="cb-write"
        aria-selected="${write}" tabindex="${write ? 0 : -1}">Write from scratch</button>
    </div>
    <div class="cb-add-panel" id="cb-add-video" role="tabpanel" aria-labelledby="cb-tab-video"${write ? " hidden" : ""}>
      <div role="group" aria-labelledby="cb-tab-video">${cbRowsHtml("add", formats.length + 1, batch)}</div>
      <div class="bp-actions cb-add-actions">
        <button type="submit" class="btn" id="cb-add-go" disabled>Add 0 videos</button>
        <span class="lbl" id="cb-add-count" role="status" aria-live="polite"></span>
      </div>
      <p class="bp-msg cb-msg" id="cb-add-msg" role="status" aria-live="polite"></p>
    </div>
    ${cbWriteHtml(id, write)}
  </form>`;
}

// ---------- Write from scratch (owner, 2026-10-13; plan ~/.claude/plans/agency-note-images-and-scratch-formats.md) ----------
// A page to write the script on, like a doc: a title, then the words as they are said. Everything downstream is
// beat-based (send doc, PDF, notes, images, files on beats, fingerprints), so the page splits into beats by one rule,
// shown above it before anything is typed: a blank line (or a line of ---) starts the next beat; a line starting "do:"
// is what to do, "on screen:" is text on screen, everything else is what they say. The beats it makes show live
// beside the page, drawn exactly as the finished card draws them (agBeatHtml). The page is saved to localStorage as it
// is typed (closing the tab loses nothing). "Create format" or Cmd/Ctrl+Enter makes one finished format with no
// video (cbIsScratch); from then on it is edited like any other card.
const CB_SCRATCH_DO = /^\s*do\s*:\s*/i;
const CB_SCRATCH_SHOW = /^\s*(?:on[\s-]?screen|text on screen)\s*:\s*/i;
const CB_SCRATCH_SAY = /^\s*say\s*:\s*/i;
const CB_SCRATCH_RULE = /^\s*-{3,}\s*$/;
/** The page's beats: [{ t: "", say, do, show, orig: "" }] — cbReadEditor's shape, so nothing downstream can tell. */
function cbScratchParse(text) {
  const blocks = [];
  let cur = [];
  for (const line of String(text ?? "").replace(/\r\n?/g, "\n").split("\n")) {
    if (!line.trim() || CB_SCRATCH_RULE.test(line)) { if (cur.length) blocks.push(cur); cur = []; continue; }
    cur.push(line);
  }
  if (cur.length) blocks.push(cur);
  const join = (a) => a.join(" ").replace(/\s+/g, " ").trim();
  return blocks.map((lines) => {
    const say = [], act = [], show = [];
    for (const line of lines) {
      if (CB_SCRATCH_DO.test(line)) act.push(line.replace(CB_SCRATCH_DO, ""));
      else if (CB_SCRATCH_SHOW.test(line)) show.push(line.replace(CB_SCRATCH_SHOW, ""));
      else say.push(line.replace(CB_SCRATCH_SAY, ""));
    }
    return { t: "", say: join(say), do: join(act), show: join(show), orig: "" };
  }).filter((b) => b.say || b.do || b.show);
}
/** The title typed, else the first line (up to 60 characters, cut at a word), the way an untitled doc names itself. */
function cbScratchTitle(title, beats) {
  const own = String(title ?? "").replace(/\s+/g, " ").trim();
  if (own) return own.slice(0, 120);
  const b = beats[0] || {};
  const first = String(b.say || b.show || b.do || "").trim();
  if (first.length <= 60) return first;
  const cut = first.slice(0, 60);
  const sp = cut.lastIndexOf(" ");
  return (sp > 30 ? cut.slice(0, sp) : cut).replace(/[\s,;:.–—-]+$/, "") + "…";
}
const CB_WRITE_MAX = 20000;   // characters on the page; Create refuses more (keeps a brief well under the 512 KB sent-doc cap)
const CB_WRITE_PH = "Did you know your phone can do this?\n\nHere's the trick nobody shows you.\ndo: hold the phone up to the camera\non screen: 3 taps, that's it\n\nTry it tonight and tell me if it worked.";
const CB_ADD_MODE = new Map();   // campaign id -> "video" | "write": the tab last chosen
let CB_WRITE_FOCUS = null;       // campaign id whose writer takes focus on its next paint (the composer's Write from scratch)
let CB_WRITING = false;          // a Create is in flight
const cbWriteKey = (id) => `lynxr_cb_write:${id}`;
function cbWriteDraft(id) {
  try {
    const d = JSON.parse(localStorage.getItem(cbWriteKey(id)) || "null");
    return { title: typeof d?.title === "string" ? d.title : "", body: typeof d?.body === "string" ? d.body : "" };
  } catch { return { title: "", body: "" }; }
}
function cbWriteDraftSave(id, title, body) {
  try {
    if (!title.trim() && !body.trim()) localStorage.removeItem(cbWriteKey(id));
    else localStorage.setItem(cbWriteKey(id), JSON.stringify({ title, body, at: Date.now() }));
  } catch { /* storage off or full: the words stay on screen */ }
}
function cbWriteMode(id) {
  if (CB_ADD_MODE.has(id)) return CB_ADD_MODE.get(id);
  const d = cbWriteDraft(id);
  return d.title.trim() || d.body.trim() ? "write" : "video";
}
function cbWriteHtml(id, shown) {
  const d = cbWriteDraft(id);
  return `<div class="cb-add-panel cb-write" id="cb-write" role="tabpanel" aria-labelledby="cb-tab-write"${shown ? "" : " hidden"}>
    <p class="note cb-write-rules" id="cb-write-rules">Write it the way it's said. A blank line starts the next beat. Start a line with <strong>do:</strong> for what to do, or <strong>on screen:</strong> for text on screen.</p>
    <div class="cb-write-grid">
      <div class="cb-write-page">
        <input type="text" class="cb-write-title" id="cb-write-title" value="${escapeHtml(d.title)}" placeholder="Untitled script"
          aria-label="Title" autocomplete="off">
        <textarea class="cb-write-body grow" id="cb-write-body" rows="12" aria-label="Script" aria-describedby="cb-write-rules"
          placeholder="${escapeHtml(CB_WRITE_PH)}">${escapeHtml(d.body)}</textarea>
      </div>
      <section class="cb-write-preview" aria-labelledby="cb-write-ph">
        <div class="cb-write-phead"><span class="cb-lbl" id="cb-write-ph">Beats</span><span class="lbl" id="cb-write-count" aria-live="polite"></span></div>
        <div class="cb-write-beats" id="cb-write-beats"></div>
      </section>
    </div>
    <div class="bp-actions cb-write-actions">
      <button type="button" class="btn" id="cb-write-go" aria-keyshortcuts="Meta+Enter Control+Enter" disabled>Create format</button>
    </div>
    <p class="bp-msg cb-msg" id="cb-write-msg" role="status" aria-live="polite"></p>
  </div>`;
}
/** The live beats, their count, and whether Create can be pressed. */
function cbWriteSync() {
  const body = document.getElementById("cb-write-body");
  const out = document.getElementById("cb-write-beats");
  const count = document.getElementById("cb-write-count");
  const go = document.getElementById("cb-write-go");
  if (!body || !out || !count || !go) return;
  const beats = cbScratchParse(body.value);
  const spoken = beats.some((b) => b.say);
  out.innerHTML = beats.length
    ? agBeatsHtml(beats.map((b) => agBeatHtml("", [["SAY", "say", b.say], ["DO", "do", b.do], ["ON SCREEN", "onscreen", b.show]],
      spoken, false, null)).join(""), false)
    : `<p class="note cb-write-empty">Your beats show here as you write.</p>`;
  const over = body.value.length > CB_WRITE_MAX;
  const said = over
    ? `${body.value.length.toLocaleString("en-US")} of ${CB_WRITE_MAX.toLocaleString("en-US")} characters — too long`
    : cbPlural(beats.length, "beat", "beats");
  if (count.textContent !== said) count.textContent = said;
  count.classList.toggle("cb-write-over", over);
  go.disabled = !beats.length || over;
}
/** One finished format with no video, then the page is cleared and the new card takes focus. Nothing is queued. */
async function cbWriteCreate(client, id) {
  const rec = CB_CACHE.get(id);
  const title = document.getElementById("cb-write-title");
  const body = document.getElementById("cb-write-body");
  const go = document.getElementById("cb-write-go");
  const msg = () => document.getElementById("cb-write-msg");
  if (!rec || !title || !body || !go || CB_WRITING) return;
  const beats = cbScratchParse(body.value);
  if (!beats.length) { cbMsg(msg(), "Write at least one line first.", "bad", true); body.focus(); return; }
  if (body.value.length > CB_WRITE_MAX) {
    cbMsg(msg(), `A script holds ${CB_WRITE_MAX.toLocaleString("en-US")} characters at most.`, "bad", true);
    body.focus();
    return;
  }
  if (rec.formats.length >= CB_MAX_FORMATS) {
    cbMsg(msg(), `This campaign holds the maximum of ${CB_MAX_FORMATS} formats. Delete one to add another.`, "bad", true);
    return;
  }
  CB_WRITING = true;
  const face = go.textContent;
  go.disabled = true;
  go.textContent = "Creating…";
  const pos = rec.formats.reduce((m, f) => Math.max(m, f.position ?? 0), -1) + 1;
  const script = { title: cbScratchTitle(title.value, beats), hook: "", needs: [], setting: "", lighting: "", framing: "",
    audio: "", beats, caption: "", creator_note: "", strategy_note: "" };
  let fid = null;
  try {
    const made = await sbFetch("/rest/v1/lynxr_campaign_formats?select=id", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ campaign_id: id, position: pos, source_url: "", job: "script", status: "done", phase: "",
        attempts: 0, finished_at: new Date().toISOString(), script, ...(CB_COLS === true ? { script_mode: "adapt" } : {}) }),
    });
    fid = Array.isArray(made) ? made[0]?.id || null : null;
  } catch (ex) {
    CB_WRITING = false;
    if (go.isConnected) { go.textContent = face; go.disabled = false; }
    cbMsg(msg(), cbErrorSentence(ex, "create"), "bad", true);
    return;
  }
  CB_WRITING = false;
  cbWriteDraftSave(id, "", "");
  title.value = "";
  body.value = "";
  let late = false;
  try { await cbLoadCampaign(id); } catch { late = true; }
  CB_LISTS.delete(client.id);
  if (CAMPAIGN_VIEW?.id !== id) return;
  renderBriefsKeepScroll();
  const card = fid ? document.getElementById(`cb-f-${fid}`) : null;
  if (card) {
    card.scrollIntoView({ block: "start" });
    window.scrollBy(0, -90);
    card.focus({ preventScroll: true });
    cbMsg(document.getElementById(`cb-fmsg-${fid}`),
      "Created. Click any line to change it, or use the pencil to add a hook, needs and notes for creators.", "good", true);
  } else {
    cbMsg(document.getElementById("cb-write-msg"), late ? "Created — reload to see it." : "Created.", late ? "bad" : "good", late);
  }
}
/** The tabs (click, and the arrow / Home / End keys of an ARIA tab list), the page (draft, live beats, Enter in the
    title goes to the page, Cmd/Ctrl+Enter creates) and Create. Called by cbBindView on every paint. */
function cbWireWrite(host, client, id) {
  const tabs = [...host.querySelectorAll("#cb-add .cb-add-tab")];
  const title = document.getElementById("cb-write-title");
  const body = document.getElementById("cb-write-body");
  const go = document.getElementById("cb-write-go");
  const setMode = (mode, focus) => {
    CB_ADD_MODE.set(id, mode);
    for (const t of tabs) {
      const on = t.dataset.mode === mode;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute("aria-controls"));
      if (panel) panel.hidden = !on;
    }
    if (focus) tabs.find((t) => t.dataset.mode === mode)?.focus();
    if (mode === "write" && body) { cbGrow(body); cbWriteSync(); }
  };
  tabs.forEach((t) => {
    t.addEventListener("click", () => setMode(t.dataset.mode, false));
    t.addEventListener("keydown", (e) => {
      const k = tabs.indexOf(t);
      const to = e.key === "ArrowRight" ? tabs[(k + 1) % tabs.length]
        : e.key === "ArrowLeft" ? tabs[(k - 1 + tabs.length) % tabs.length]
        : e.key === "Home" ? tabs[0] : e.key === "End" ? tabs[tabs.length - 1] : null;
      if (!to) return;
      e.preventDefault();
      setMode(to.dataset.mode, true);
    });
  });
  if (!title || !body || !go) return;
  const keep = () => { cbWriteDraftSave(id, title.value, body.value); cbWriteSync(); };
  title.addEventListener("input", keep);
  body.addEventListener("input", keep);
  title.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.isComposing) { e.preventDefault(); body.focus(); }
  });
  [title, body].forEach((el) => el.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey) || e.isComposing) return;
    e.preventDefault();
    if (!go.disabled) cbWriteCreate(client, id);
  }));
  go.addEventListener("click", () => cbWriteCreate(client, id));
  cbWriteSync();
  if (CB_WRITE_FOCUS === id) {
    CB_WRITE_FOCUS = null;
    setMode("write", false);
    title.closest(".cb-write")?.scrollIntoView({ block: "start" });
    window.scrollBy(0, -90);
    (title.value.trim() ? body : title).focus({ preventScroll: true });
  }
}

function renderCampaignView(host, client, id) {
  const rec = CB_CACHE.get(id);
  if (!rec || !rec.campaign) {
    const err = CB_LOAD_ERR.get(id);
    const gone = rec && !rec.campaign;
    let inner;
    if (gone) inner = `<div class="empty"><p>This campaign brief no longer exists.</p></div>`;
    else if (err) {
      const text = err === "missing" ? "Campaign briefs aren't installed yet — run <code>supabase/campaigns.sql</code> in the Supabase SQL editor."
        : err === "denied" ? "This account can't read campaign briefs." : "Couldn't load this campaign brief.";
      inner = `<div class="empty">${emptyMark("confused")}<p>${text}</p>${err === "other" ? `<p><button type="button" class="ghost" id="cb-load-retry">Try again</button></p>` : ""}</div>`;
    } else {
      inner = `<div class="loader" role="status" aria-live="polite">${loaderMark()}
        <div class="loader-text"><div class="lbl">Opening the campaign brief…</div></div></div>`;
    }
    host.innerHTML = cbCrumbsHtml(client, "Campaign brief") + inner;
    cbBindCrumbs();
    document.getElementById("cb-load-retry")?.addEventListener("click", () => { CB_LOAD_ERR.delete(id); renderBriefs(); });
    if (gone) CB_CACHE.delete(id);
    if (!rec && !err && !CB_LOADING.has(id)) {
      CB_LOADING.add(id);
      cbLoadCampaign(id)
        .catch((ex) => { CB_LOAD_ERR.set(id, cbError(ex)); })
        .finally(() => { CB_LOADING.delete(id); if (CAMPAIGN_VIEW?.id === id) renderBriefsKeepScroll(); });
    }
    return;
  }

  CB_PENDING = false;
  const keep = host.dataset.cbView === id ? [...host.querySelectorAll("#cb-add .cb-row")].map((r) => ({ v: r.querySelector(".cb-row-input")?.value || "", k: !!r.querySelector(".cb-keep-box")?.checked })) : [];
  CB_ADD_KEEP = keep.some((x) => x.v.trim()) ? { id, values: keep } : null;
  host.dataset.cbView = id;
  const { campaign } = rec;
  const formats = cbSorted(rec);
  const fe = CB_FIELD_EDIT && CB_FIELD_EDIT.id === id ? CB_FIELD_EDIT.field : null;
  /* THE CAMPAIGN AS IT IS NOW. Read from CB_CACHE on every call, not from this render's `rec`, so an
     in-place edit made since the page drew is in what gets sent. `prev` is the doc creators already
     have (agencySendDoc keeps their version of a format that is mid-regeneration). */
  const sendDoc = (prev) => {
    const r = CB_CACHE.get(id) || rec;
    return agencySendDoc(r.campaign, cbSorted(r), client, prev);
  };
  const name = campaign.name || "Untitled campaign";
  host.innerHTML = `
    ${cbCrumbsHtml(client, name)}
    <div class="page-head cb-head">
      <div class="minw0">
        ${fe === "name"
          ? `<input type="text" class="cb-name-input" id="cb-name-input" value="${escapeHtml(campaign.name || "")}"
               aria-label="Campaign name — Enter saves, Escape cancels" autocomplete="off">`
          : `<div class="cb-title-row"><div class="bcard-title cb-name">${escapeHtml(name)}</div>
               <button type="button" class="ghost icon-only cb-rename" id="cb-rename" aria-label="Rename this campaign" title="Rename">${CB_ICON.edit}</button></div>`}
        <div class="lbl">${escapeHtml((campaign.created_at || "").slice(0, 10))} · <span id="cb-fcount"></span></div>
      </div>
      <div class="cb-export">
        ${cbSendToggleHtml("campaign", id)}
        <button type="button" class="ghost cb-copy-new" id="cb-copy-new" data-title="Start the next brief with this one's ready formats, requirements and files. Nothing is regenerated.">Copy to new brief</button>
        <button type="button" class="btn cb-pdf-btn" id="cb-pdf" data-title="Save the creator brief as a PDF: ready formats only, no agency notes.">Download PDF</button>
        ${cbCanDelete(campaign) ? `<button type="button" class="ghost danger icon-only b-del" id="cb-del-campaign"
          aria-label="Delete this campaign brief" title="Delete this campaign brief">${TRASH_SVG}</button>` : ""}
      </div>
    </div>
    <p class="note cb-notready" id="cb-notready" hidden></p>
    <p class="bp-msg cb-msg" id="cb-view-msg" role="status" aria-live="polite"></p>
    <div id="cb-send-wrap">${cbSendPanelHtml("campaign", id, [client?.company, campaign.brand_context?.name])}${cbSentListHtml("campaign", id, sendDoc)}</div>
    <div class="cb-progress">
      <div class="cb-progress-line" id="cb-progress-text" role="status" aria-live="polite"></div>
      <div class="cb-bar" aria-hidden="true"><div class="cb-bar-fill" id="cb-bar-fill"></div></div>
      <p class="note cb-lane" id="cb-lane" hidden></p>
    </div>
    ${cbRequirementsHtml(campaign, fe)}
    ${cbSendShowsFiles("campaign", id) ? "" : bfSectionHtml("campaign", id)}
    ${cbAgencyHtml(campaign, fe)}
    ${cbLibHtml(client, id)}
    <div class="fmt-grid cb-grid" id="cb-grid">
      ${formats.length ? formats.map((f, i) => cbCardHtml(f, i, formats.length)).join("")
        : `<div class="empty"><p>No formats in this brief yet. Add one from the format library above, paste a link below, or write one from scratch.</p></div>`}
    </div>
    ${cbAddHtml(formats, id)}`;

  cbBindCrumbs();
  host.querySelectorAll(".cb-format").forEach((card) => cbBindCard(card, id));
  cbBindView(host, client, id);
  cbLibWireView(host, client, id);   // format library + "Copy to new brief" (campaign-format-library.md)
  cbBindSend(host, "campaign", id, sendDoc,
    () => { if (CAMPAIGN_VIEW?.id === id) renderBriefsKeepScroll(); });
  cbWireGrow(host);
  cbPaintSummary(id);
  if (fe === "name") { const inp = document.getElementById("cb-name-input"); inp?.focus(); inp?.select(); }
  else if (fe) host.querySelector(`.cb-field-editor[data-field="${fe}"] :is(textarea, input)`)?.focus();
  if (cbProgress(formats).working > 0) cbEnsurePoll(id); else cbClearPollTimer();
  if (ROSTER === null && !ROSTER_ERR) rostLoad();
  agEnsureSent("campaign", id, () => { if (CAMPAIGN_VIEW?.id === id) renderBriefsKeepScroll(); });
  bfBind(host, "campaign", id);    // file actions redraw only the files block — open editors keep their text
}

/** Progress line, bar, export buttons, not-ready note and lane reason — all
    updated in place, so a poll never has to repaint the page for them. */
function cbPaintSummary(id) {
  const rec = CB_CACHE.get(id);
  if (!rec || CAMPAIGN_VIEW?.id !== id) return;
  const formats = rec.formats;
  const p = cbProgress(formats);
  let reading = 0, writing = 0, queued = 0;
  for (const f of formats) {
    if (f.status === "running") { if (f.phase === "writing") writing++; else reading++; }
    else if (f.status === "queued") queued++;
  }
  const parts = [`${p.ready} of ${p.total} ready`];
  if (reading) parts.push(`${reading} reading`);
  if (writing) parts.push(`${writing} writing`);
  if (queued) parts.push(`${queued} queued`);
  if (p.failed) parts.push(`${p.failed} failed`);
  const text = document.getElementById("cb-progress-text");
  if (text) text.textContent = p.total ? parts.join(" · ") : "No formats yet";
  const fill = document.getElementById("cb-bar-fill");
  if (fill) fill.style.width = p.total ? `${(p.ready / p.total) * 100}%` : "0%";
  const count = document.getElementById("cb-fcount");
  if (count) count.textContent = cbPlural(p.total, "format", "formats");
  for (const bid of ["cb-send-toggle", "cb-copy-new", "cb-pdf"]) {
    const b = document.getElementById(bid);
    if (!b) continue;
    b.disabled = p.ready === 0;
    b.title = p.ready === 0 ? "No format is ready yet" : (b.dataset.title || "");
  }
  // The note under the send button: which formats a send carries (agencySendDoc keeps
  // only status "done"), or — with nothing ready — why the button is disabled. "Copy
  // brief" and "Download PDF" used to sit beside it; both left on 2026-09-23 (owner).
  const nr = document.getElementById("cb-notready");
  if (nr) {
    const left = p.total - p.ready;
    nr.hidden = !(p.total && (left || !p.ready));
    nr.textContent = !p.ready
      ? "Send to creators and Download PDF unlock once a format is ready."
      : `A send or the PDF carries only the ${cbPlural(p.ready, "ready format", "ready formats")} — ${left} still generating or failed.`;
  }
  cbPaintLane(id);
}

/** "Why is nothing happening?" Only asked when something has sat queued for
    more than 2 minutes with nothing running. No spend cap exists (owner,
    2026-09-14), so the only reasons are a missing table or no/stale worker. */
function cbPaintLane(id) {
  const el = document.getElementById("cb-lane");
  const rec = CB_CACHE.get(id);
  if (!el || !rec) return;
  const now = Date.now();
  const running = rec.formats.some((f) => f.status === "running");
  const stuck = !running && rec.formats.some((f) => f.status === "queued"
    && !(f.retry_at && new Date(f.retry_at).getTime() > now)
    && now - new Date(f.updated_at || 0).getTime() > 120000);
  if (!stuck) { el.hidden = true; return; }
  if (CB_LANE && CB_LANE.at && now - CB_LANE.at < 30000) {
    const v = CB_LANE.value;
    const fresh = v && v.at && now - new Date(v.at).getTime() < 15 * 60000;
    el.textContent = fresh && v.state === "tables_missing"
      ? "The worker can't find the campaign tables — run supabase/campaigns.sql in the Supabase SQL editor."
      : "Waiting for the worker.";
    el.hidden = false;
    return;
  }
  if (CB_LANE?.fetching) return;
  CB_LANE = { value: CB_LANE?.value ?? null, at: 0, fetching: true };
  cbLaneState().then((value) => {
    CB_LANE = { value, at: Date.now(), fetching: false };
    if (CAMPAIGN_VIEW?.id === id) cbPaintLane(id);
  });
}

function cbEditorBusy() {
  if (CB_EDITING.size || CB_REGEN.size || CB_REPLACE.size || CB_FIELD_EDIT) return true;
  if ([...document.querySelectorAll("#cb-add .cb-row-input")].some((i) => i.value.trim())) return true;
  const a = document.activeElement;
  const host = document.getElementById("briefs-host");
  return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && host?.contains(a)) || (!!host && agEditInFlight(host));
}
function cbFlushPending(id) {
  if (CB_PENDING && !cbEditorBusy() && CAMPAIGN_VIEW?.id === id) renderBriefsKeepScroll();
}

function cbClearPollTimer() { clearInterval(CB_POLL_T); CB_POLL_T = null; CB_POLL_ID = null; }
/** Leaving the campaign view: stop the poll and forget per-view editor state. */
function cbStopPoll() {
  cbClearPollTimer();
  CB_EDITING.clear(); CB_REGEN.clear(); CB_REPLACE.clear();
  CB_FIELD_EDIT = null; CB_PENDING = false;
}
function cbEnsurePoll(id) {
  if (CB_POLL_T && CB_POLL_ID === id) return;
  cbClearPollTimer();
  CB_POLL_ID = id;
  CB_POLL_T = setInterval(() => cbPollTick(id), CB_POLL_MS);
}

async function cbPollTick(id) {
  if (CAMPAIGN_VIEW?.id !== id) { cbClearPollTimer(); return; }
  if (document.hidden || document.getElementById("panel-briefs")?.hidden || CB_POLL_BUSY) return;
  const rec = CB_CACHE.get(id);
  if (!rec) return;
  if (cbProgress(rec.formats).working === 0) { cbClearPollTimer(); return; }
  CB_POLL_BUSY = true;
  const before = new Map(rec.formats.map((f) => [f.id, JSON.stringify(f)]));
  const order = cbSorted(rec).map((f) => f.id).join(",");
  let changed = false;
  try { changed = await cbPoll(id); } catch { /* transient — the next tick tries again */ }
  finally { CB_POLL_BUSY = false; }
  if (CAMPAIGN_VIEW?.id !== id) return;
  const cur = CB_CACHE.get(id);
  if (!changed || !cur) { cbPaintLane(id); return; }
  if (cbSorted(cur).map((f) => f.id).join(",") !== order) {
    // A format was added, removed or reordered elsewhere: numbering changes.
    if (cbEditorBusy()) { CB_PENDING = true; cbPaintSummary(id); } else renderBriefsKeepScroll();
    return;
  }
  // Same formats, same order: repaint only the cards that changed. A card with
  // an editor open, a focused field or a playing clip is left alone and caught
  // up once the editor closes.
  for (const f of cur.formats) {
    if (before.get(f.id) === JSON.stringify(f)) continue;
    const card = document.getElementById(`cb-f-${f.id}`);
    const a = document.activeElement;
    const focusedField = card && ((a && card.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))
      || agEditInFlight(card));   // a script line being typed in, or changed and unsaved
    const playing = card && [...card.querySelectorAll("video")].some((vd) => !vd.paused);
    if (CB_EDITING.has(f.id) || CB_REGEN.has(f.id) || CB_REPLACE.has(f.id) || focusedField || playing) {
      CB_PENDING = true;
      continue;
    }
    cbRepaintCard(id, f.id);
  }
  cbPaintSummary(id);
  if (cbProgress(cur.formats).working === 0) cbClearPollTimer();
}

function cbRepaintCard(campaignId, fid, focusSel) {
  const rec = CB_CACHE.get(campaignId);
  const old = document.getElementById(`cb-f-${fid}`);
  if (!rec || !old) { renderBriefsKeepScroll(); return; }
  const formats = cbSorted(rec);
  const i = formats.findIndex((x) => x.id === fid);
  if (i < 0) { renderBriefsKeepScroll(); return; }
  const tpl = document.createElement("template");
  tpl.innerHTML = cbCardHtml(formats[i], i, formats.length).trim();
  const card = tpl.content.firstElementChild;
  old.replaceWith(card);
  cbBindCard(card, campaignId);
  cbWireGrow(card);
  bfRepaint("campaign", campaignId);               // its files-on-beats rows, and the files block's "on … beat" lines
  if (focusSel) (card.querySelector(focusSel) || card).focus();
}

async function cbMove(campaignId, fid, dir) {
  const rec = CB_CACHE.get(campaignId);
  if (!rec) return;
  const formats = cbSorted(rec);
  const i = formats.findIndex((x) => x.id === fid);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= formats.length) return;
  const a = formats[i], b = formats[j];
  let pa = a.position ?? i, pb = b.position ?? j;
  if (pa === pb) { pa = i; pb = j; }
  a.position = pb; b.position = pa;
  renderBriefsKeepScroll();
  const card = document.getElementById(`cb-f-${fid}`);
  const want = card?.querySelector(dir < 0 ? ".cb-up" : ".cb-down");
  (want && !want.disabled ? want : card?.querySelector(dir < 0 ? ".cb-down" : ".cb-up") || card)?.focus();
  try {
    await Promise.all([cbPatchFormat(a.id, { position: pb }), cbPatchFormat(b.id, { position: pa })]);
  } catch {
    try { await cbLoadCampaign(campaignId); } catch { /* keep the optimistic order on screen */ }
    if (CAMPAIGN_VIEW?.id !== campaignId) return;
    renderBriefsKeepScroll();
    cbMsg(document.getElementById("cb-view-msg"), "Couldn't save the new order — reloaded the campaign.", "bad", true);
  }
}

/** Merge a request body into the cached format after a successful PATCH. The
    worker-derived aliases (cover/clip/…) go with the source a replace clears. */
function cbMergeLocal(f, body) {
  Object.assign(f, body);
  if ("source" in body && body.source === null) Object.assign(f, { cover: null, clip: null, duration: null, title: "" });
  delete f.source;
}

function cbBindCard(card, campaignId) {
  const fid = card.dataset.fid;
  const get = () => CB_CACHE.get(campaignId)?.formats.find((x) => x.id === fid);
  const fmsg = () => document.getElementById(`cb-fmsg-${fid}`);
  const repaint = (sel) => cbRepaintCard(campaignId, fid, sel);
  const after = () => { cbPaintSummary(campaignId); cbEnsurePoll(campaignId); };
  const notice = CB_NOTICE.get(fid);               // a card message that outlives a repaint (cbNotice, AUTOSAVE)
  if (notice && notice.until > Date.now()) cbMsg(fmsg(), notice.text, notice.tone, notice.tone === "bad");
  else CB_NOTICE.delete(fid);

  card.querySelector(".cb-up")?.addEventListener("click", () => cbMove(campaignId, fid, -1));
  card.querySelector(".cb-down")?.addEventListener("click", () => cbMove(campaignId, fid, +1));
  /* A line edited in place is written as `edited.beats` (a hook, CTA or caption as `edited.hook`, `.cta`, `.caption`),
     the same override the format editor saves (cbView lays `edited` over `script`), so "Revert to generated" undoes all
     of it. Writes go through the outbox (cbOutboxPut, AUTOSAVE): the cache and localStorage have them at once, the
     PATCH follows and retries until it lands, and the card head says Saving… / Saved / Couldn't save. */
  agWireInlineEdit(card.querySelector(".cb-info"), () => (get() ? {
    pencil: true,
    read: () => { const f = get(); return f ? (cbView(f).beats || []) : null; },
    write: (beats, burst) => {
      const f = get();
      if (!f) throw new Error("gone");
      const edited = { ...(f.edited || {}), beats };
      const notes = CB_NOTES === true ? cbNotesAfterLineEdit(f, beats, burst) : null;   // notes follow their beat
      const hadImgs = notes ? cbNoteImgRefs(f.beat_notes) : [];
      cbOutboxPut(campaignId, f, notes ? { edited, beat_notes: notes } : { edited });
      if (notes) cbNoteImgsSweep(campaignId, hadImgs);   // a removed beat's note images go with it (protect() keeps beats with notes)
    },
    readTop: (field) => { const f = get(); return f ? String(cbView(f)[field] ?? "") : null; },
    writeTop: (field, val) => {
      const f = get();
      if (!f) throw new Error("gone");
      cbOutboxPut(campaignId, f, { edited: { ...(f.edited || {}), [field]: val } });
    },
    // Clearing every line of a beat removes it, but not a beat that carries a note for creators: on a mere blur that
    // would take the note (and its images) with it. The editor's Remove beat is the deliberate way.
    protect: (i) => {
      const f = get();
      const n = f && CB_NOTES === true ? cbNotesView(f)[i] : null;
      return n && (n.text || n.imgs.length)
        ? "This beat has a note for creators, so it wasn't removed. To remove it, open the editor (the pencil) and press Remove beat."
        : "";
    },
    status: (state) => cbSavePaint(fid, state),
    failText: (ex) => cbErrorSentence(ex, "save"),
    saved: (field) => {
      bfRepaint("campaign", campaignId);           // a reworded beat may now be flagged "beat changed"
      // an untitled format is headed by its hook: keep the head in step without a repaint
      const v = get() && cbView(get());
      const title = card.querySelector(".cb-title");
      if (field === "hook" && v && title) title.textContent = v.title || v.hook || "Untitled format";
      const chips = card.querySelector(".cb-chips");
      if (!chips || cbIsScratch(get()) || [...chips.querySelectorAll(".chip")].some((c) => c.textContent === "edited")) return;   // written from scratch: never "edited"
      const chip = document.createElement("span");
      chip.className = "chip";
      chip.textContent = "edited";
      chips.prepend(chip);
    },
    repaint: () => repaint(),
  } : null));
  card.querySelector(".cb-edit")?.addEventListener("click", () => {
    CB_REGEN.delete(fid); CB_EDITING.add(fid); repaint('[data-ed="title"]');
  });
  card.querySelector(".cb-regen")?.addEventListener("click", () => {
    if (CB_REGEN.has(fid)) { CB_REGEN.delete(fid); repaint(".cb-regen"); cbFlushPending(campaignId); }
    else { CB_REGEN.add(fid); repaint(get()?.script_mode === "verbatim" ? ".cb-regen-row .cb-keep-box" : "[data-regen-note]"); }
  });
  card.querySelector(".cb-regen-cancel")?.addEventListener("click", () => {
    CB_REGEN.delete(fid); repaint(".cb-regen"); cbFlushPending(campaignId);
  });
  card.querySelector(".cb-regen-row .cb-keep-box")?.addEventListener("change", (e) => {
    const n = card.querySelector(".cb-regen-note"); if (n) n.hidden = e.target.checked;
  });
  card.querySelector(".cb-regen-row")?.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); CB_REGEN.delete(fid); repaint(".cb-regen"); cbFlushPending(campaignId); }
  });
  card.querySelector(".cb-regen-go")?.addEventListener("click", async (e) => {
    const f = get();
    if (!f) return;
    const btn = e.currentTarget;
    const kb = card.querySelector(".cb-regen-row .cb-keep-box");
    const body = cbRegenerateBody(f, (card.querySelector("[data-regen-note]")?.value || "").trim(),
      kb ? (kb.checked ? "verbatim" : "adapt") : undefined);
    btn.disabled = true;
    // Regenerating moves `edited` into script_prev (process_campaigns): the edits must be on the server first, or they
    // would land after the new script and be laid over it (AUTOSAVE).
    if (!(await cbOutboxFlush(fid))) { btn.disabled = false; cbMsg(fmsg(), CB_UNSAVED_TEXT, "bad", true); return; }
    try {
      await cbPatchFormat(fid, body);
      cbMergeLocal(get() || f, body);
      CB_REGEN.delete(fid);
      repaint(".cb-state");
      after();
    } catch (ex) {
      e.target.closest("button").disabled = false;
      cbMsg(fmsg(), cbErrorSentence(ex, "regenerate"), "bad", true);
    }
  });
  card.querySelector(".cb-restore")?.addEventListener("click", async (e) => {
    const f0 = get();
    if (!f0?.script_prev) return;
    const btn = e.currentTarget;
    btn.disabled = true;
    // The swap keeps today's `edited` as the new previous version: it must be the saved one (AUTOSAVE).
    if (!(await cbOutboxFlush(fid))) { btn.disabled = false; cbMsg(fmsg(), CB_UNSAVED_TEXT, "bad", true); return; }
    const f = get() || f0;
    const body = cbRestoreBody(f);
    try {
      await cbPatchFormat(fid, body);
      cbMergeLocal(f, body);
      repaint();
      cbMsg(fmsg(), "Previous version restored — the one it replaced is kept as the new previous.", "good");
    } catch (ex) {
      e.target.closest("button").disabled = false;
      cbMsg(fmsg(), cbErrorSentence(ex, "save"), "bad", true);
    }
  });
  card.querySelector(".cb-retry")?.addEventListener("click", async (e) => {
    const f = get();
    if (!f) return;
    const body = cbRetryBody();
    e.currentTarget.disabled = true;
    try {
      await cbPatchFormat(fid, body);
      cbMergeLocal(f, body);
      repaint();
      after();
    } catch (ex) {
      e.target.closest("button").disabled = false;
      cbMsg(fmsg(), cbErrorSentence(ex, "save"), "bad", true);
    }
  });
  card.querySelector(".cb-replace")?.addEventListener("click", () => {
    if (CB_REPLACE.has(fid)) { CB_REPLACE.delete(fid); repaint(".cb-replace"); cbFlushPending(campaignId); }
    else { CB_REPLACE.add(fid); repaint(".cb-replace-input"); }
  });
  const rform = card.querySelector(".cb-replace-form");
  rform?.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); CB_REPLACE.delete(fid); repaint(".cb-replace"); cbFlushPending(campaignId); }
  });
  rform?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const rec = CB_CACHE.get(campaignId);
    const f = get();
    if (!rec || !f) return;
    const input = rform.querySelector("input");
    const existing = new Set(rec.formats.filter((x) => x.id !== fid).map((x) => canonUrl(x.source_url)));
    const parsed = cbParseLinks(input.value, existing);
    const refuse = (t) => { cbMsg(fmsg(), t, "bad", true); markInvalid(input, `cb-fmsg-${fid}`); input.focus(); };
    if (!parsed.length) return refuse("Paste a TikTok or Instagram video link.");
    if (parsed.length > 1) return refuse("Paste one link to replace this one.");
    const r = parsed[0];
    if (!r.ok) {
      return refuse(r.why === "youtube" ? "YouTube isn't supported yet."
        : r.why === "duplicate" ? "That video is already in this campaign."
        : r.why === "not supported" ? CB_ERROR_TEXT.off_platform : "That isn't a link.");
    }
    const kb = card.querySelector(".cb-err-body > .cb-keep .cb-keep-box");
    const body = cbReplaceLinkBody(r.url, kb ? (kb.checked ? "verbatim" : "adapt") : undefined);
    try {
      await cbPatchFormat(fid, body);
      cbMergeLocal(f, body);
      CB_REPLACE.delete(fid);
      repaint(".cb-state");
      after();
    } catch (ex) {
      cbMsg(fmsg(), cbErrorSentence(ex, "save"), "bad", true);
    }
  });
  rform?.querySelector("input")?.addEventListener("input", (e) => clearInvalid(e.target));

  // ---- the format editor ----
  const form = card.querySelector(".cb-editor");
  if (form) {
    const renumber = () => form.querySelectorAll(".cb-beat-field").forEach((fs, k) => {
      fs.querySelector(".cb-beat-n").textContent = String(k + 1);
      fs.querySelector(".cb-beat-insert")?.setAttribute("aria-label", `Add a beat above beat ${k + 1}`);
      fs.querySelector(".cb-beat-play")?.setAttribute("aria-label", `Play the original for beat ${k + 1}`);
    });
    const wireRemove = (fs) => fs.querySelector(".cb-beat-remove").addEventListener("click", () => {
      const next = fs.nextElementSibling || fs.previousElementSibling;
      fs.remove();
      renumber();
      form.dispatchEvent(new Event("input", { bubbles: true }));   // a removed beat is a change the editor saves (AUTOSAVE)
      (next?.querySelector("input, textarea") || form.querySelector(".cb-beat-add")).focus();
    });
    /* A new, empty beat. It goes into the DOM beside the others rather than through a repaint, so
       whatever has been typed into the other beats stays exactly where it is. Its time is left blank:
       the neighbours' times are never shifted behind the editor's back. */
    const newBeat = (place) => {
      const tpl = document.createElement("template");
      tpl.innerHTML = cbBeatFieldHtml({}, 0, null, cbIsScratch(get())).trim();
      const fs = tpl.content.firstElementChild;
      place(fs);
      wireBeat(fs);
      cbWireGrow(fs);
      renumber();
      fs.querySelector("input").focus();
    };
    const wireBeat = (fs) => {
      wireRemove(fs);
      fs.querySelector(".cb-beat-insert").addEventListener("click", () => newBeat((n) => fs.before(n)));
    };
    form.querySelectorAll(".cb-beat-field").forEach(wireBeat);
    form.querySelector(".cb-beat-add").addEventListener("click", () =>
      newBeat((n) => form.querySelector(".cb-beat-list").appendChild(n)));
    /* IMAGES IN A NOTE (plan agency-note-images-and-scratch-formats). Delegated on the form, so a beat added with
       "+ add beat here" needs no wiring. PASTE: an image on the clipboard goes into that beat's note, but only when
       the clipboard holds no plain text — words win, so pasting a prompt or a spreadsheet pastes the words as before.
       DROP onto the note (bfGuardPage lets .cb-bnote-field through). + ADD IMAGE chooses. The x takes one out: one
       uploaded since the editor opened loses its bytes now; a saved one goes when the note is saved. */
    if (CB_NOTES === true) {
      const fsOf = (el) => el?.closest?.(".cb-beat-field") || null;
      form.addEventListener("paste", (e) => {
        const ta = e.target.closest?.('[data-bt="note"]');
        const cd = e.clipboardData;
        if (!ta || !cd) return;
        const files = [...(cd.files || [])].filter((x) => /^(image|video)\//.test(x.type));
        if (!files.length || (cd.getData("text/plain") || "").trim()) return;
        e.preventDefault();
        cbNoteImgUpload(form, fsOf(ta), files, campaignId, { pasted: true });
      });
      form.addEventListener("change", (e) => {
        const inp = e.target.closest?.(".cb-bnote-add input[type=file]");
        if (!inp) return;
        const files = [...inp.files];
        inp.value = "";
        if (files.length) cbNoteImgUpload(form, fsOf(inp), files, campaignId);
      });
      form.addEventListener("click", (e) => {
        const x = e.target.closest?.(".cb-bnote-img-x");
        if (!x) return;
        const fs = fsOf(x);
        const gone = cbNoteImgsOf(fs).find((m) => m.path === x.dataset.path);
        cbNoteImgsSet(fs, cbNoteImgsOf(fs).filter((m) => m.path !== x.dataset.path));
        form.dispatchEvent(new Event("input", { bubbles: true }));   // AUTOSAVE
        if (gone && !gone.id) {
          form._noteUp?.delete(gone.path);
          sbFreshToken().then(() => sbDeleteFile(BF_BUCKET, gone.path)).catch(() => {});
        }
        fs?.querySelector(".cb-bnote-add input")?.focus();
      });
      const zone = (e) => e.target.closest?.(".cb-bnote-field") || null;
      form.addEventListener("dragover", (e) => {
        const z = zone(e);
        if (!z || ![...(e.dataTransfer?.types || [])].includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        z.classList.add("over");
      });
      form.addEventListener("dragleave", (e) => {
        const z = zone(e);
        if (z && !z.contains(e.relatedTarget)) z.classList.remove("over");
      });
      form.addEventListener("drop", (e) => {
        const z = zone(e);
        if (!z) return;
        e.preventDefault();
        z.classList.remove("over");
        const files = [...(e.dataTransfer?.files || [])];
        if (files.length) cbNoteImgUpload(form, fsOf(z), files, campaignId);
      });
    }
    /* THE EDITOR SAVES ITSELF (owner, 2026-11-02; plan ~/.claude/plans/autosave-edits.md). Every change is copied to
       localStorage at once (cbEdDraftKey: a reload reopens the editor with it) and handed to the outbox AG_AUTOSAVE_MS
       after the last one (at least every AG_AUTOSAVE_MAX_MS), when focus leaves the editor, when the view changes
       (form._flushNow, from agFlushAll), and on Done. There is no Cancel: what was typed is kept. Done (or Escape) saves
       and closes; it stays open only to point at what cannot be saved yet: a bad Original time, a note on a beat with
       nothing on it, an image still uploading or whose file row failed. Revert to generated is the way back.
       Images taken out of a note lose their files only once the editor has closed AND its save has landed. */
    const openImgs = cbNoteImgRefs(get()?.beat_notes);   // what the saved notes pointed at when the editor opened
    const draftKey = cbEdDraftKey(fid);
    let edT = null, edFirst = 0, edRev = 0, edBusy = null, edClosed = false;
    const writeDraft = () => {
      edRev += 1;
      try {
        localStorage.setItem(draftKey, JSON.stringify({ at: new Date().toISOString(), load: AG_PAGE_LOAD, campaignId,
          body: cbReadEditor(form), notes: CB_NOTES === true ? cbNotesFromEditor(form) : null }));
      } catch { /* private window or full storage: the outbox still saves */ }
    };
    const fail = (el, text, done) => {
      form._refused = true;
      if (el) markInvalid(el, `cb-fmsg-${fid}`);
      cbNotice(fid, text, "bad", 60000);   // a notice, not a bare message: the card repaints right after a reload restores a draft
      cbSavePaint(fid, "stopped");
      if (done && el) el.focus();
      return false;
    };
    // One pass: check what cannot be saved, give pasted images their rows, hand whatever changed to the outbox.
    // false = something is not saved (and the message says what).
    const saveOnce = async (done) => {
      if (edClosed) return true;
      if (!get()) return false;
      const rev = edRev;
      const badOrig = [...form.querySelectorAll('.cb-beat-field [data-bt="orig"]')]
        .find((inp) => inp.value.trim() && !cbOrigParse(inp.value));
      if (badOrig) {
        const n = [...form.querySelectorAll(".cb-beat-field")].indexOf(badOrig.closest(".cb-beat-field")) + 1;
        return fail(badOrig, `Beat ${n}: write where it is in the original in seconds, like 8-12s or 0:08-0:12. Nothing in this editor saves until then.`, done);
      }
      const noteBad = CB_NOTES === true ? cbEditorNoteProblem(form, { uploading: done }) : null;
      if (noteBad) return fail(noteBad.el, noteBad.text, done);
      // Only an image without its row gives this pass anything to wait for; otherwise it runs straight through, so a
      // flush on pagehide hands the outbox its body before the page goes.
      let imgFail = null;
      const needsRows = CB_NOTES === true && [...form.querySelectorAll(".cb-beat-field")].some((fs) => cbNoteImgsOf(fs).some((m) => !m.id));
      if (needsRows) { try { await cbNoteImgsCommit(form, campaignId); } catch (ex) { imgFail = ex; } }
      const f = get();
      if (!f || edClosed) return !!f;
      const body = cbReadEditor(form);
      const notesNow = CB_NOTES === true ? cbNotesFromEditor(form) : null;
      const notesChanged = !!notesNow && agDocCanon(notesNow) !== agDocCanon(Array.isArray(f.beat_notes) ? f.beat_notes : []);
      // Nothing changed: nothing is written, so an unchanged editor never marks the format "edited".
      const v = cbView(f);
      const same = Object.keys(body.edited).every((k) =>
        JSON.stringify(body.edited[k]) === JSON.stringify(k === "needs" || k === "beats"
          ? (k === "needs" ? (v.needs || []).map((s) => String(s).trim()).filter(Boolean)
            : (v.beats || []).map((b) => ({ t: (b.t || "").trim(), say: (b.say || "").trim(), do: (b.do || "").trim(), show: (b.show || "").trim(), orig: cbOrigCanon(b.orig || "") }))
              .filter((b) => b.say || b.do || b.show))
          : String(v[k] || "").trim()));
      const ownNow = (Array.isArray(f.staff_needs) ? f.staff_needs : []).map((s) => String(s).trim()).filter(Boolean);
      const sameOwn = !("staff_needs" in body) || JSON.stringify(body.staff_needs) === JSON.stringify(ownNow);
      if (!(same && sameOwn && body.internal_note === (f.internal_note || "").trim() && !notesChanged)) {
        if (same) delete body.edited;                    // only the agency's own needs, the internal note or notes changed: not "edited"
        if (notesChanged) body.beat_notes = notesNow;    // notes alone never mark the format "edited"
        cbOutboxPut(campaignId, f, body);
      }
      if (edRev === rev) { try { localStorage.removeItem(draftKey); } catch { /* private window */ } }   // it is in the outbox now
      if (imgFail) {
        form._refused = true;
        cbNotice(fid, `An image in a note isn't saved yet: ${bfErrorSentence(imgFail, "save it")}. It's tried again on your next change, and when you press Done.`, "bad", 60000);
        cbSavePaint(fid, "stopped");
        return false;
      }
      form._refused = false;
      if (CB_NOTICE.get(fid)?.tone === "bad") CB_NOTICE.delete(fid);   // the refusal is fixed; a "restored" notice stays
      form.querySelectorAll('[aria-invalid="true"]').forEach((el) => clearInvalid(el));
      const m = fmsg();
      if (m?.classList.contains("bad")) { m.textContent = ""; m.className = "bp-msg cb-msg"; }
      const o = CB_OUTBOX.get(fid);
      if (!o?.body && !o?.stopped) cbSavePaint(fid, o?.acked ? "saved" : "");
      return true;
    };
    const runSave = (done = false) => {
      clearTimeout(edT); edT = null; edFirst = 0;
      if (edBusy) return edBusy.then(() => runSave(done));
      edBusy = saveOnce(done).finally(() => { edBusy = null; });
      return edBusy;
    };
    const schedule = () => {
      if (edClosed) return;
      writeDraft();
      cbSavePaint(fid, "saving");
      if (!edFirst) edFirst = Date.now();
      clearTimeout(edT);
      edT = setTimeout(() => runSave(false), Math.max(0, Math.min(AG_AUTOSAVE_MS, edFirst + AG_AUTOSAVE_MAX_MS - Date.now())));
    };
    form.addEventListener("input", schedule);
    form.addEventListener("focusout", (e) => { if (!edClosed && !form.contains(e.relatedTarget)) runSave(false); });
    // Closing for good: once its save has landed, images no note keeps lose their files (rows first, then bytes).
    const finish = (sel) => {
      edClosed = true;
      clearTimeout(edT); edT = null;
      try { localStorage.removeItem(draftKey); } catch { /* private window */ }
      CB_EDITING.delete(fid); repaint(sel); cbFlushPending(campaignId);
      cbOutboxFlush(fid).then((landed) => {
        if (!landed) return;
        cbNoteImgsDiscard(form, campaignId, get());
        cbNoteImgsSweep(campaignId, openImgs);
      });
    };
    const done = async () => {
      if (edClosed) return;
      const btn = form.querySelector(".cb-ed-save");
      if (btn) btn.disabled = true;
      const ok = await runSave(true);
      if (btn) btn.disabled = false;
      if (ok && !edClosed) finish(".cb-edit");
    };
    form.addEventListener("submit", (e) => { e.preventDefault(); done(); });
    form.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); done(); } });
    form.querySelector(".cb-ed-revert")?.addEventListener("click", async (e) => {
      const f = get();
      if (!f || edClosed) return;
      e.currentTarget.disabled = true;
      edClosed = true;                       // nothing typed before this click is saved after it
      clearTimeout(edT); edT = null;
      await edBusy;                          // a save already running reaches the outbox first; the revert replaces it
      cbOutboxPut(campaignId, get() || f, { edited: null });
      finish(".cb-edit");
      cbNotice(fid, "Back to the generated version.", "good", 5000);
    });
    // A view change (agFlushAll) or the tab going away: save now. If the editor did not survive the render, it closed.
    form._flushNow = () => {
      if (edClosed) return;
      runSave(false).then(() => {
        if (edClosed || CB_EDITING.has(fid)) return;
        edClosed = true;
        cbOutboxFlush(fid).then((landed) => {
          if (!landed) return;
          cbNoteImgsDiscard(form, campaignId, get());
          cbNoteImgsSweep(campaignId, openImgs);
        });
      });
    };
    // Reopened with a draft from an earlier visit (cbOutboxOverlay): it saves itself as soon as it can.
    const d0 = cbEdDraftRead(fid);
    if (d0 && d0.load !== AG_PAGE_LOAD) schedule();
  }

  const del = card.querySelector(".cb-del");
  if (del) armDelete(del, "Delete", async () => {
    const rec = CB_CACHE.get(campaignId);
    try {
      await cbDeleteFormat(fid);
      cbOutboxDrop(fid);                             // its unsaved edits and drafts go with it (AUTOSAVE)
      if (rec) {
        const goneImgs = cbNoteImgRefs(rec.formats.find((x) => x.id === fid)?.beat_notes);   // its note images leave too
        const order = cbSorted(rec).map((x) => x.id);
        const at = order.indexOf(fid);
        rec.formats = rec.formats.filter((x) => x.id !== fid);
        CB_EDITING.delete(fid); CB_REGEN.delete(fid); CB_REPLACE.delete(fid);
        renderBriefsKeepScroll();
        const nextId = order[at + 1] || order[at - 1];
        (nextId ? document.getElementById(`cb-f-${nextId}`) : document.querySelector("#cb-add .cb-row-input"))?.focus();
        cbMsg(document.getElementById("cb-view-msg"), "Format deleted.", "good");
        cbNoteImgsSweep(campaignId, goneImgs);
      }
    } catch (ex) {
      cbMsg(fmsg(), cbErrorSentence(ex, "delete"), "bad", true);
    }
  });
  cbWireOriginal(card);
}

/* ---- THE ORIGINAL FOLLOWS THE BEATS: wiring (plan ~/.claude/plans/lynxr-agency-beat-sync.md) ----
   Per card, every render. A beat with an `orig` lights while the playhead is inside its stretch (several can
   light: two beats may recreate one moment). Clicking a beat MOVES the playhead and never starts sound — the
   creator app's rule (owner, 2026-08-25), and lines here are edited in place too. The "orig 0:08" chip, or an
   editor beat's Play, plays that stretch and pauses at its end. While it plays, the lit beat is kept on screen
   by moving the page the least it can: never while someone is typing, nor for 6s after they scroll or press a
   navigation key themselves. The player's own controls are exempt — scrubbing is "take me there". */
let CB_HANDS_OFF = 0;
let CB_HANDS_WIRED = false;
function cbWireHandsOff() {
  if (CB_HANDS_WIRED) return;
  CB_HANDS_WIRED = true;
  const off = (e) => {
    if (e.target?.closest?.(".ag-original")) return;
    CB_HANDS_OFF = Date.now() + 6000;
  };
  document.addEventListener("wheel", off, { passive: true, capture: true });
  document.addEventListener("touchmove", off, { passive: true, capture: true });
  document.addEventListener("pointerdown", off, true);
  document.addEventListener("keydown", (e) => {
    if (/^(Arrow|Page|Home|End|Tab)/.test(e.key) || e.key === " "
      || e.target?.closest?.("[data-edit], input, textarea")) off(e);
  }, true);
}
const cbTyping = () => {
  const el = document.activeElement;
  return !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
};
/** How far to scroll so `el` sits clear of whatever covers the screen: the agency header, and on phones the
    sticky player. 0 when it already is. One geometry for cbFollow and cbWireFieldFocus. */
function cbClearDy(el, split) {
  const r = el.getBoundingClientRect();
  if (!r.height) return 0;
  const panel = split.querySelector(":scope > .ag-original[open]");
  const p = panel ? panel.getBoundingClientRect() : null;
  // Stacked (phones): the sticky player covers the top of the screen, so "in view" starts under it.
  const over = !!p && p.left < r.right && p.right > r.left && p.top < innerHeight / 2
    && getComputedStyle(panel).position === "sticky";
  const top = over ? p.bottom + 8 : 84;          // 84 = under the agency header (12px inset + 52px bar) + air
  // The on-screen keyboard shrinks the visual viewport, not innerHeight.
  const bottom = (window.visualViewport ? visualViewport.offsetTop + visualViewport.height : innerHeight) - 16;
  let dy = 0;
  if (r.top < top) dy = r.top - top;
  else if (r.bottom > bottom) dy = Math.min(r.top - top, r.bottom - bottom);
  return Math.abs(dy) < 2 ? 0 : dy;
}
function cbFollow(el, split) {
  if (Date.now() < CB_HANDS_OFF || cbTyping() || el.closest("details:not([open])")) return;
  const dy = cbClearDy(el, split);
  if (!dy) return;
  window.scrollBy({ top: dy, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
/* The editor (polish 2026-10-05): a field that gains focus is never left under the header or the phone's
   sticky player. CSS already parks the player while an input has focus, but a field reached by Tab, by
   Save's "Beat N: …" refusal, or landed on by the browser's own focus scroll can still sit under the
   header — or, for a focused button, under the player. Two frames later (after the CSS has switched the
   player to static), move the page the least it can, instantly: the person is about to type. */
function cbWireFieldFocus(split) {
  split.addEventListener("focusin", (e) => {
    const el = e.target;
    if (!el?.closest?.(".cb-editor")) return;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (document.activeElement !== el) return;
      const dy = cbClearDy(el, split);
      if (dy) window.scrollBy({ top: dy, behavior: "auto" });
    }));
  });
}

function cbWireOriginal(card) {
  const split = card.querySelector(".cb-split");
  if (split?.classList.contains("cb-ed-split")) cbWireFieldFocus(split);   // with or without a clip
  const vid = split?.querySelector(":scope > .ag-original video.cb-clip");
  if (!split || !vid) return;                    // a busy or failed card, or no clip: nothing to follow
  cbWireHandsOff();
  const ed = split.classList.contains("cb-ed-split");
  const lis = ed ? [] : [...split.querySelectorAll(".ref-main li.bp-beat[data-os]")];
  lis.forEach((li) => {
    li.classList.add("bp-seekable");
    li.title = `Move the original to ${cbClock(Number(li.dataset.os))}`;
  });
  // The editor's links are read live from its Original fields, so a typed value works at once.
  const targets = () => (ed
    ? [...split.querySelectorAll(".cb-beat-field")].map((el) => [el, cbOrigParse(el.querySelector('[data-bt="orig"]')?.value)])
    : lis.map((li) => [li, { s: Number(li.dataset.os), e: Number(li.dataset.oe) }]));
  let lit = [], stopAt = null, raf = 0, ours = false, wasFocused = false, touched = false;
  const mark = (follow) => {
    if (!touched) return;                                   // nothing lights until the video is played or moved
    const t = vid.currentTime;
    const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : Infinity;
    const now = targets().filter(([, o]) => {
      if (!o || o.s >= dur - 0.05) return false;           // a stretch past the clip's end never lights
      const end = Math.min(o.e, dur);
      return t >= o.s && (t < end || (end >= dur - 0.05 && t >= dur - 0.05));
    }).map(([el]) => el);
    if (now.length === lit.length && now.every((el, k) => el === lit[k])) return;
    lit.forEach((el) => { el.classList.remove("on"); el.removeAttribute("aria-current"); });
    now.forEach((el) => { el.classList.add("on"); el.setAttribute("aria-current", "true"); });
    lit = now;
    if (follow && now[0]) cbFollow(now[0], split);
  };
  const stopLoop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; };
  const watch = () => {                                     // frame-accurate stop at the stretch's end
    raf = 0;
    if (stopAt == null || vid.paused) return;
    if (vid.currentTime >= stopAt - 0.04) { vid.pause(); return; }
    raf = requestAnimationFrame(watch);
  };
  const jump = (s, then) => {
    if (vid.closest("details:not([open])")) return;          // never into a panel that is shut
    CB_HANDS_OFF = 0;                                         // an explicit "take me there" re-arms follow
    // +0.01s: land INSIDE the stretch, so the beat that asked lights even if the seek rounds down a frame.
    const go = () => { ours = true; try { vid.currentTime = s + 0.01; } catch { ours = false; } then?.(); };
    if (vid.readyState >= 1) go(); else vid.addEventListener("loadedmetadata", go, { once: true });
  };
  const playRange = (o) => jump(o.s, () => { stopAt = o.e; vid.play().catch(() => { stopAt = null; }); });
  vid.addEventListener("timeupdate", () => mark(!vid.paused));
  vid.addEventListener("seeking", () => { touched = true; if (!ours) stopAt = null; });   // a scrub cancels the stop
  vid.addEventListener("seeked", () => { ours = false; mark(true); });
  vid.addEventListener("play", () => {
    touched = true;
    document.querySelectorAll("video.cb-clip").forEach((v) => { if (v !== vid && !v.paused) v.pause(); });
    mark(true);
    if (lit[0]) cbFollow(lit[0], split);     // pressing play on an already-lit beat (mark saw no change) still brings it on screen
    if (stopAt != null && !raf) raf = requestAnimationFrame(watch);
  });
  vid.addEventListener("pause", () => { stopAt = null; ours = false; stopLoop(); });
  split.addEventListener("pointerdown", (e) => {            // was this line already being edited?
    const f = e.target.closest?.("[data-edit]");
    wasFocused = !!f && document.activeElement === f;
  }, true);
  split.addEventListener("click", (e) => {
    const btn = e.target.closest(".cb-origt, .cb-beat-play");
    if (btn) {
      const o = btn.classList.contains("cb-beat-play")
        ? cbOrigParse(btn.closest(".cb-beat-field")?.querySelector('[data-bt="orig"]')?.value)
        : { s: Number(btn.dataset.os), e: Number(btn.dataset.oe) };
      if (o) playRange(o);
      return;
    }
    if (ed || e.target.closest("button, a, input, textarea, .ag-original, .bfb, .bnote")) return;
    if (wasFocused) return;                                   // refining a selection must not yank the video
    const li = e.target.closest("li.bp-beat[data-os]");
    const sel = window.getSelection();
    if (!li || (sel && !sel.isCollapsed)) return;
    stopAt = null;
    jump(Number(li.dataset.os));
  });
  if (ed) split.addEventListener("input", (e) => {
    if (!e.target.matches?.('[data-bt="orig"]')) return;
    clearInvalid(e.target);
    const b = e.target.closest(".cb-beat-field")?.querySelector(".cb-beat-play");
    if (b) b.disabled = !cbOrigParse(e.target.value);
    if (vid.currentTime > 0 || !vid.paused) mark(false);
  });
}

function cbBindView(host, client, id) {
  const rec = () => CB_CACHE.get(id);
  const vmsg = () => document.getElementById("cb-view-msg");

  // Rename: pencil -> input; Enter saves, Escape cancels.
  document.getElementById("cb-rename")?.addEventListener("click", () => {
    CB_FIELD_EDIT = { id, field: "name" }; renderBriefsKeepScroll();
  });
  const nameInput = document.getElementById("cb-name-input");
  nameInput?.addEventListener("keydown", async (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      CB_FIELD_EDIT = null; renderBriefsKeepScroll();
      document.getElementById("cb-rename")?.focus();
      return;
    }
    if (e.key !== "Enter") return;
    e.preventDefault();
    const name = nameInput.value.trim();
    if (!name) { cbMsg(vmsg(), "A campaign brief needs a name.", "bad", true); return; }
    nameInput.disabled = true;
    try {
      await cbPatchCampaign(id, { name });
      rec().campaign.name = name;
      const row = CB_LISTS.get(client.id)?.rows?.find((r) => r.id === id);
      if (row) row.name = name;
      CB_FIELD_EDIT = null;
      renderBriefsKeepScroll();
      document.getElementById("cb-rename")?.focus();
      // The name also goes to every creator who already has this brief (agRenameSent). Then the Sent to
      // list is re-read so it does not show the rename as an unsent edit; that repaint waits while an
      // editor is open (cbEditorBusy / CB_PENDING), the same rule the campaign poll keeps.
      agRenameSent("campaign", id, name).then(async ({ renamed, failed }) => {
        if (renamed) await agEnsureSent("campaign", id, null, true);
        if (CAMPAIGN_VIEW?.id !== id) return;
        if (renamed) { if (cbEditorBusy()) CB_PENDING = true; else renderBriefsKeepScroll(); }
        if (failed) {
          cbMsg(vmsg(), "Renamed here, but creators who have this brief still see the old name — press Send to creators again.", "bad", true);
        } else if (renamed) {
          cbMsg(vmsg(), "Renamed — creators who have this brief see the new name.", "good");
        }
      });
    } catch (ex) {
      nameInput.disabled = false;
      nameInput.focus();
      cbMsg(vmsg(), cbErrorSentence(ex, "save"), "bad", true);
    }
  });

  host.querySelectorAll(".cb-field-edit").forEach((btn) => btn.addEventListener("click", () => {
    CB_FIELD_EDIT = { id, field: btn.dataset.field };
    renderBriefsKeepScroll();
  }));
  host.querySelectorAll(".cb-field-editor").forEach((ed) => {
    const field = ed.dataset.field;
    const cancel = () => {
      CB_FIELD_EDIT = null;
      renderBriefsKeepScroll();
      document.querySelector(`.cb-field-edit[data-field="${field}"]`)?.focus();
      cbFlushPending(id);
    };
    ed.querySelector(".cb-fe-cancel").addEventListener("click", cancel);
    ed.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); cancel(); } });
    ed.querySelector(".cb-fe-save").addEventListener("click", async (e) => {
      const r = rec();
      if (!r) return;
      let fields;
      if (field === "brand") fields = { brand_context: readBrandForm(ed.querySelector(".cb-brand-form"), r.campaign.brand_context || {}) };
      else fields = { [field]: (ed.querySelector("[data-fe]").value || "").trim() };
      e.currentTarget.disabled = true;
      try {
        await cbPatchCampaign(id, fields);
        Object.assign(r.campaign, fields);
        CB_FIELD_EDIT = null;
        renderBriefsKeepScroll();
        document.querySelector(`.cb-field-edit[data-field="${field}"]`)?.focus();
        if (field === "brand") {
          cbMsg(vmsg(), "Brand context saved. It applies to formats generated or regenerated from now on — existing formats keep their text.", "good");
        } else cbMsg(vmsg(), "Saved.", "good");
        cbFlushPending(id);
      } catch (ex) {
        e.target.closest("button").disabled = false;
        cbMsg(vmsg(), cbErrorSentence(ex, "save"), "bad", true);
      }
    });
  });

  document.getElementById("cb-agency")?.addEventListener("toggle", (e) => {
    if (e.target.open) CB_AGENCY_OPEN.add(id); else CB_AGENCY_OPEN.delete(id);
  });

  const delBtn = document.getElementById("cb-del-campaign");
  if (delBtn) armDelete(delBtn, "Delete", async () => {
    try {
      await cbDeleteCampaign(id);
      CB_CACHE.delete(id);
      const e2 = CB_LISTS.get(client.id);
      if (e2?.rows) e2.rows = e2.rows.filter((r) => r.id !== id);
      CAMPAIGN_VIEW = null;
      renderBriefs();
      cbMsg(document.getElementById("cb-msg"), "Campaign brief deleted.", "good");
    } catch (ex) {
      cbMsg(vmsg(), cbErrorSentence(ex, "delete"), "bad", true);
    }
  });

  // ---- Download PDF (back 2026-09-25, owner: "bring back the download as pdf option") ----
  document.getElementById("cb-pdf")?.addEventListener("click", () => cbSavePdf(id, client));

  // ---- add inspiration videos (one row per link) ----
  const addForm = document.getElementById("cb-add");
  const addRows = addForm?.querySelector('[data-rows="add"]');
  const existingCanon = () => new Set((rec()?.formats || []).map((f) => canonUrl(f.source_url)));
  const addGo = document.getElementById("cb-add-go");
  const addCount = document.getElementById("cb-add-count");
  const addCtl = addRows ? cbWireRows(addRows, {
    existing: existingCanon,
    onChange: (parsed) => {
      const { ready, skipped } = cbRowsCount(parsed);
      addGo.disabled = ready === 0;
      addGo.textContent = `Add ${cbPlural(ready, "video", "videos")}`;
      addCount.textContent = ready || skipped ? `${ready} ready` + (skipped ? ` · ${skipped} skipped` : "") : "";
    },
  }) : null;
  if (addCtl) {
    // Typed rows survive this view's own repaints (a reorder, a poll catch-up).
    if (CB_ADD_KEEP?.id === id) addCtl.setValues(CB_ADD_KEEP.values); else addCtl.paint();
    CB_ADD_KEEP = null;
  }
  addForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const r = rec();
    if (!r || !addCtl) return;
    const parsed = addCtl.parsed();
    const ok = parsed.filter((p) => p.r?.ok);
    const amsg = document.getElementById("cb-add-msg");
    if (!ok.length) {
      const bad = parsed.find((p) => p.r);
      cbMsg(amsg, bad ? cbWhySentence(bad.r.why) : "Paste one or more TikTok or Instagram video links.", "bad", true);
      (bad || parsed[0]).input.focus();
      return;
    }
    const items = ok.map((p) => ({ url: p.r.url, mode: p.keep ? "verbatim" : "adapt" })).slice(0, CB_MAX_FORMATS - r.formats.length);
    const maxPos = r.formats.reduce((m, f) => Math.max(m, f.position ?? 0), -1);
    addGo.disabled = true;
    if (items.some((it) => it.mode === "verbatim")) {
      const ready = await cbColsReady();
      if (ready !== "yes") {
        cbMsg(amsg, cbColsSentence(ready), "bad", true);
        addGo.disabled = false;
        return;
      }
    }
    try {
      await cbAddFormats(id, items, maxPos + 1);
    } catch (ex) {
      addGo.disabled = false;
      cbMsg(amsg, cbErrorSentence(ex, "add links to"), "bad", true);
      return;
    }
    addCtl.reset();                    // before the repaint, so nothing is carried over
    let note = `Added ${cbPlural(items.length, "video", "videos")}.`;
    try { await cbLoadCampaign(id); }
    catch { note += " Couldn't refresh the list — reload to see them."; }
    if (CAMPAIGN_VIEW?.id !== id) return;
    renderBriefsKeepScroll();
    cbMsg(document.getElementById("cb-add-msg"), note, "good");
    document.querySelector("#cb-add .cb-row-input")?.focus();
  });
  cbWireWrite(host, client, id);                   // the "Write from scratch" tab (plan agency-note-images-and-scratch-formats)
}

// ---------- The format library + copies (plan: ~/.claude/plans/campaign-format-library.md) ----------

/** A library row: light columns only — `source` (the worker's whole read) is never listed. */
const CB_LIB_FMT = "id,campaign_id,position,source_url,cover:source->>cover,platform:source->>platform,"
  + "duration:source->>duration,s_title:script->>title,s_hook:script->>hook,e_title:edited->>title,e_hook:edited->>hook";
/** What a copy reads off its source row: every column a finished format's breakdown lives in. */
const CB_COPY_COLS = "id,campaign_id,position,source_url,job,source,analysis,script,edited,internal_note";

/** The title a format card heads with (cbCardHtml: v.title || v.hook), from the light columns. An edit that
    has the key wins even when it is "" — the same as cbView's spread. */
const cbLibTitle = (f) => (f.e_title ?? f.s_title) || (f.e_hook ?? f.s_hook) || cbShortUrl(f.source_url);
/** Canonical links already in the open brief — the identity cbParseLinks already refuses a duplicate on. */
/** Formats written from scratch have no link, so nothing marks one "already here": each Add makes another copy. */
const cbLibHere = (id) => new Set((CB_CACHE.get(id)?.formats || []).filter((f) => !cbIsScratch(f)).map((f) => canonUrl(f.source_url)));

async function cbLibLoad(clientId, openId) {
  const camps = await sbFetch(`/rest/v1/lynxr_campaigns?client_id=eq.${encodeURIComponent(clientId)}`
    + `&id=neq.${openId}&select=id,name,instructions,internal_notes,created_at&order=created_at.desc`);
  let formats = [], files = [];
  if (camps.length) {
    const ids = camps.map((c) => c.id).join(",");
    formats = await sbFetch(`/rest/v1/lynxr_campaign_formats?campaign_id=in.(${ids})&status=eq.done`
      + `&select=${CB_LIB_FMT}&order=position.asc`);
    // Files are optional here: unreadable (not installed, a blip) just means the groups don't count them.
    files = await sbFetch(`/rest/v1/lynxr_brief_files?source_kind=eq.campaign&source_id=in.(${ids})`
      + `&select=id,source_id,path,name,size,mime,uploaded_at&order=uploaded_at.asc`).catch(() => []);
  }
  const groups = camps.map((c) => ({
    c,
    formats: formats.filter((f) => f.campaign_id === c.id).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
    files: (files || []).filter((f) => f.source_id === c.id),
  })).filter((g) => g.formats.length);
  const rec = { clientId, groups, at: Date.now() };
  CB_LIB.set(openId, rec);
  return rec;
}

/** Load once, reuse for 60s; force=true reloads. Repaints only the library block when it lands. */
function cbLibEnsure(client, id, force) {
  const cur = CB_LIB.get(id);
  if (!force && cur && Date.now() - cur.at < 60000) return;
  if (CB_LIB_LOADING.has(id)) return;
  CB_LIB_LOADING.add(id);
  cbLibLoad(client.id, id)
    .catch((ex) => { CB_LIB.set(id, { error: cbError(ex), at: Date.now() }); })
    .finally(() => { CB_LIB_LOADING.delete(id); if (CAMPAIGN_VIEW?.id === id) cbLibRepaint(client, id); });
}

/** Copies finished formats into campaign `targetId` as READY rows. Nothing is regenerated: each new row is
    born status "done" with the source's link, worker read (`source`), analysis, script, staff edits and
    internal note, so the worker's claim (pipeline/campaign_queue.py: status queued, or running with a stale
    lease) never matches it and no model is called. RESET, not copied: id, campaign_id, position (appended
    from startPos), created_at/updated_at (defaults), attempts 0, phase "", retry_at/claimed_* and error_*
    (column defaults), regen_note "", script_prev null (no "Restore previous version" of another brief's
    history), timings null, finished_at = now. A source that is not "done" any more, or whose link is already
    in the target (`here`), is skipped; `room` caps how many land. Returns { added, pairs, skipped } — added
    are CB_FULL-shaped rows for CB_CACHE, pairs are { from: source row (CB_COPY_COLS), to: added row }. */
async function cbCopyFormats(targetId, ids, { startPos = 0, room = CB_MAX_FORMATS, here = new Set() } = {}) {
  const skipped = { here: 0, full: 0, notReady: 0 };
  if (!ids.length) return { added: [], pairs: [], skipped };
  const src = await sbFetch(`/rest/v1/lynxr_campaign_formats?id=in.(${ids.join(",")})&status=eq.done`
    + `&select=${CB_COPY_COLS + (CB_COLS === true ? CB_NEW_COLS : "") + (CB_NOTES === true ? ",beat_notes" : "")}&order=position.asc`);
  skipped.notReady = ids.length - src.length;
  const seen = new Set(here);
  const take = [];
  for (const f of src) {
    const k = cbIsScratch(f) ? "" : canonUrl(f.source_url);   // no link, no duplicate to refuse
    if (k && seen.has(k)) { skipped.here++; continue; }
    if (take.length >= room) { skipped.full++; continue; }
    if (k) seen.add(k);
    take.push(f);
  }
  if (!take.length) return { added: [], pairs: [], skipped };
  const now = new Date().toISOString();
  const rows = take.map((f, i) => ({
    campaign_id: targetId, position: startPos + i, source_url: f.source_url,
    job: f.job || "script", status: "done", phase: "", attempts: 0,
    source: f.source ?? null, analysis: f.analysis ?? null, script: f.script ?? null,
    edited: f.edited ?? null, internal_note: f.internal_note || "",
    script_prev: null, regen_note: "", finished_at: now,
    ...(CB_COLS === true ? { script_mode: f.script_mode || "adapt", staff_needs: Array.isArray(f.staff_needs) ? f.staff_needs : [] } : {}),
    ...(CB_NOTES === true ? { beat_notes: Array.isArray(f.beat_notes) ? f.beat_notes : [] } : {}),
  }));
  const made = await sbFetch("/rest/v1/lynxr_campaign_formats?select=id,position,created_at,updated_at", {
    method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(rows),
  });
  // The cards need CB_FULL's shape. Re-read it; if that read fails the rows DID land, so build the same
  // shape from what was sent rather than report a failure that would invite a duplicate retry.
  let full = null;
  try {
    full = await cbSelFull((sel) => `/rest/v1/lynxr_campaign_formats?id=in.(${made.map((m) => m.id).join(",")})&select=${sel}`);
  } catch { full = null; }
  const pairs = [];
  for (const m of made) {
    const i = rows.findIndex((r) => r.position === m.position);
    if (i < 0) continue;
    let to = (full || []).find((x) => x.id === m.id);
    if (!to) {
      const b = rows[i], s = b.source || {};
      to = { ...b, id: m.id, created_at: m.created_at, updated_at: m.updated_at,
        retry_at: null, error_kind: "", error_detail: "", retryable: true,
        cover: s.cover ?? null, clip: s.clip ?? null, platform: s.platform ?? null,
        duration: s.duration ?? null, title: s.meta?.title ?? null };
      delete to.source;                        // CB_CACHE never holds the worker's whole read (see CB_FULL)
    }
    pairs.push({ from: take[i], to });
  }
  return { added: pairs.map((p) => p.to), pairs, skipped };
}

/** Copies brief files onto campaign `targetId`, each as NEW bytes at a NEW path — never a second row on the
    same object: bfRemove deletes the bytes and brief_file_readable() gates a creator's download by path, so a
    shared object would vanish from one brief when removed from the other, and be readable through either.
    Storage copies server-side (POST /storage/v1/object/copy: SELECT on the source object + INSERT on the
    destination — brief_files.sql's "staff or delivered creator read" and "staff upload" policies), so nothing
    is re-uploaded. Never x-upsert (that needs an UPDATE policy staff don't have, and would overwrite). A file
    already on the target with the same name and size is reused, not copied. The per-brief caps are checked
    first (the trigger enforces them anyway). Bytes first, then the row; a failed row insert deletes the new
    bytes — bfUpload's order. Returns { copied, here, failed: [{ name, why }], map: source file id -> target
    row } — the map is what cbCopyPlacements points the copied placements at. */
async function bfCopyFiles(srcFiles, targetId) {
  const kind = "campaign", key = agSentKey(kind, targetId);
  const out = { copied: 0, here: 0, failed: [], map: new Map() };
  if (!srcFiles.length) return out;
  await bfEnsure(kind, targetId, null, true);
  const entry = BF_FILES.get(key);
  if (!entry || entry.error) {
    const why = entry?.error === "missing" ? "attachments aren't installed yet" : "couldn't read this brief's files";
    out.failed = srcFiles.map((f) => ({ name: f.name, why }));
    return out;
  }
  const rows = [...entry.rows];
  const inflight = BF_UP.get(key) || [];
  let count = rows.length + inflight.length;
  let total = rows.reduce((s, r) => s + (Number(r.size) || 0), 0) + inflight.reduce((s, u) => s + u.size, 0);
  for (const f of srcFiles) {
    const same = rows.find((r) => r.name === f.name && Number(r.size) === Number(f.size));
    if (same) { out.here++; out.map.set(f.id, same); continue; }
    if (count + 1 > BF_MAX_COUNT) { out.failed.push({ name: f.name, why: `a brief holds ${BF_MAX_COUNT} files at most` }); continue; }
    if (total + (Number(f.size) || 0) > BF_MAX_TOTAL) { out.failed.push({ name: f.name, why: `this brief's files would pass ${bfSize(BF_MAX_TOTAL)}` }); continue; }
    // A note image keeps its "note-" segment (bfIsNoteImg), so its copy is still one.
    const path = `${kind}/${bfSafe(String(targetId))}/${bfIsNoteImg(f.path) ? "note-" : ""}${bfSafe(newId())}/${bfSafe(String(f.path).split("/").pop())}`;
    try {
      await sbFreshToken();                      // storage answers an expired token with 400, not 401
      await sbFetch("/storage/v1/object/copy", {
        method: "POST", body: JSON.stringify({ bucketId: BF_BUCKET, sourceKey: f.path, destinationKey: path }),
      });
      let made;
      try {
        made = await sbFetch("/rest/v1/lynxr_brief_files?select=id,path,name,size,mime,uploaded_at", {
          method: "POST", headers: { Prefer: "return=representation" },
          body: JSON.stringify({ source_kind: kind, source_id: String(targetId), path,
            name: f.name, size: f.size, mime: f.mime || "" }),
        });
      } catch (ex) {
        sbDeleteFile(BF_BUCKET, path).catch(() => {});   // no row will ever point at these bytes
        throw ex;
      }
      const row = made[0];
      rows.push(row); count += 1; total += Number(f.size) || 0;
      out.copied += 1; out.map.set(f.id, row);
    } catch (ex) {
      out.failed.push({ name: f.name, why: bfErrorSentence(ex, "copy") });
    }
  }
  await bfEnsure(kind, targetId, null, true);
  bfRepaint(kind, targetId);                     // the files block + beat rows, and only if on screen
  return out;
}

/** "Add all": fill THIS brief's campaign requirements and internal notes from the source brief's — only where
    this brief's are empty, and never under that field's open editor. brand_context is never copied here.
    Returns "req" (requirements copied), "notes" (only notes), or false. */
async function cbFillBriefFields(id, src) {
  const rec = CB_CACHE.get(id);
  if (!rec) return false;
  const fe = CB_FIELD_EDIT?.id === id ? CB_FIELD_EDIT.field : null;
  const empty = (s) => !String(s || "").trim();
  const fields = {};
  if (fe !== "instructions" && empty(rec.campaign.instructions) && !empty(src.instructions)) fields.instructions = src.instructions;
  if (fe !== "internal_notes" && empty(rec.campaign.internal_notes) && !empty(src.internal_notes)) fields.internal_notes = src.internal_notes;
  if (!Object.keys(fields).length) return false;
  try { await cbPatchCampaign(id, fields); } catch { return false; }
  Object.assign(rec.campaign, fields);
  // In place, so an open editor elsewhere on the page keeps its text; the catch-up repaint draws the same.
  if (fields.instructions) {
    const p = document.querySelector('section[aria-labelledby="cb-req-h"] > p');
    if (p) {
      const n = document.createElement("p");
      n.className = "cb-instructions";
      n.textContent = fields.instructions;
      p.replaceWith(n);
    }
  }
  return fields.instructions ? "req" : "notes";
}

function cbLibHtml(client, id) {
  const lib = CB_LIB.get(id);
  const rec = CB_CACHE.get(id);
  const count = rec?.formats.length || 0;
  const open = CB_LIB_OPEN.has(id) ? CB_LIB_OPEN.get(id) : count < 3;
  const wrap = (sum, inner) => `<details class="cb-block cb-lib" id="cb-lib"${open ? " open" : ""}>
    <summary><span class="cb-block-title" id="cb-lib-h">Format library</span>${sum ? `<span class="lbl cb-lib-sum">${sum}</span>` : ""}</summary>
    <div class="cb-lib-body">${inner}
      <p class="bp-msg cb-msg" id="cb-lib-msg" role="status" aria-live="polite"></p></div>
  </details>`;
  const legacy = (client.briefs || []).length
    ? `<p class="note cb-lib-legacy">Picked-video briefs aren't listed — they have no stored breakdown to copy.</p>` : "";
  if (!lib) return wrap("", `<p class="note">Loading the library…</p>`);
  if (lib.error) {
    return wrap("", `<p class="note">${lib.error === "denied" ? "This account can't read campaign briefs."
      : `Couldn't load the library. <button type="button" class="ghost cb-small" id="cb-lib-retry">Try again</button>`}</p>`);
  }
  const total = lib.groups.reduce((n, g) => n + g.formats.length, 0);
  if (!total) {
    return wrap("", `<p class="note">No other <span class="cb-name">${escapeHtml(client.company)}</span> brief has a ready format yet. This brief's formats show up here in the next one.</p>${legacy}`);
  }
  const here = cbLibHere(id);
  const room = CB_MAX_FORMATS - count;
  const off = CB_LIB_BUSY || room <= 0;
  const q = (CB_LIB_Q.get(id) || "").trim().toLowerCase();
  if (!CB_LIB_GROUPS.has(id)) CB_LIB_GROUPS.set(id, new Set([lib.groups[0].c.id]));
  const shown = CB_LIB_GROUPS.get(id);
  const groups = lib.groups.map((g) => {
    let hits = 0, todo = 0;
    const rows = g.formats.map((f) => {
      const title = cbLibTitle(f);
      const key = `${title} ${f.source_url || ""}`.toLowerCase();
      const hit = !q || key.includes(q);
      if (hit) hits++;
      const inHere = here.has(canonUrl(f.source_url));
      if (!inHere) todo++;
      const cover = f.cover ? safeUrl(f.cover) : "";
      const plat = cbIsScratch(f) ? "written from scratch" : platformOf(f.source_url || "") || (f.platform ? String(f.platform) : "video");
      const dur = Number(f.duration) > 0 ? ` · ${Math.round(Number(f.duration))}s` : "";
      return `<li class="cb-lib-row" data-fid="${escapeHtml(f.id)}" data-q="${escapeHtml(key)}"${hit ? "" : " hidden"}>
        ${cover ? `<img class="cb-lib-thumb" src="${escapeHtml(cover)}" alt="" loading="lazy">` : `<span class="cb-lib-thumb" aria-hidden="true"></span>`}
        <span class="cb-lib-text"><span class="cb-lib-title cb-title">${escapeHtml(title)}</span><span class="lbl">${escapeHtml(plat)}${dur}</span></span>
        ${inHere ? `<span class="chip cb-lib-here">In this brief</span>`
          : `<button type="button" class="ghost cb-small cb-lib-add" data-fid="${escapeHtml(f.id)}" data-group="${escapeHtml(g.c.id)}"
              aria-label="Add ${escapeHtml(title)} to this brief"${off ? " disabled" : ""}>Add</button>`}
      </li>`;
    }).join("");
    const meta = [String(g.c.created_at || "").slice(0, 10), cbPlural(g.formats.length, "format", "formats")];
    if (g.files.length) meta.push(cbPlural(g.files.length, "file", "files"));
    const isOpen = q ? hits > 0 : shown.has(g.c.id);
    return `<details class="cb-lib-group" data-group="${escapeHtml(g.c.id)}"${isOpen ? " open" : ""}${hits ? "" : " hidden"}>
      <summary><span class="cb-lib-gname cb-name">${escapeHtml(g.c.name || "Untitled brief")}</span> <span class="lbl">${escapeHtml(meta.join(" · "))}</span></summary>
      <div class="cb-lib-gact">
        ${g.files.length ? `<span class="lbl">Add all brings its ${cbPlural(g.files.length, "file", "files")} too.</span>` : ""}
        <button type="button" class="ghost cb-small cb-lib-all" data-group="${escapeHtml(g.c.id)}"
          title="Adds every format not in this brief, plus its files. Fills this brief's requirements only if they're empty."${off || !todo ? " disabled" : ""}>${todo ? `Add all ${todo}` : "All in this brief"}</button>
      </div>
      <ul class="cb-lib-list">${rows}</ul>
    </details>`;
  }).join("");
  const full = room <= 0
    ? `<p class="note cb-lib-full">This brief holds the maximum of ${CB_MAX_FORMATS} formats. Delete one to add from the library.</p>` : "";
  const find = total > CB_LIB_FILTER_AT
    ? `<label class="ce-field cb-lib-find"><span class="sr-only">Filter the library</span><input type="search" id="cb-lib-q"
        value="${escapeHtml(CB_LIB_Q.get(id) || "")}" placeholder="Filter by title or link" autocomplete="off" spellcheck="false"></label>` : "";
  return wrap(`${cbPlural(total, "format", "formats")} from ${cbPlural(lib.groups.length, "other brief", "other briefs")} · added as copies, nothing regenerated`,
    `${full}${find}${groups}${legacy}`);
}

/** Redraws the library block and nothing else — the bfRepaint pattern. Keeps a focused filter focused. */
function cbLibRepaint(client, id) {
  const cur = document.getElementById("cb-lib");
  if (!cur || CAMPAIGN_VIEW?.id !== id) return;
  const typing = document.activeElement?.id === "cb-lib-q";
  const tpl = document.createElement("template");
  tpl.innerHTML = cbLibHtml(client, id).trim();
  const next = tpl.content.firstElementChild;
  if (!next) return;
  cur.replaceWith(next);
  cbLibWire(next, client, id);
  if (typing) {
    const q = next.querySelector("#cb-lib-q");
    q?.focus({ preventScroll: true });
    q?.setSelectionRange?.(q.value.length, q.value.length);
  }
}

/** Filtering hides rows and groups in place — typing never repaints anything. */
function cbLibFilter(box, id) {
  const q = (CB_LIB_Q.get(id) || "").trim().toLowerCase();
  const shown = CB_LIB_GROUPS.get(id) || new Set();
  box.querySelectorAll(".cb-lib-group").forEach((g) => {
    let hits = 0;
    g.querySelectorAll(".cb-lib-row").forEach((r) => {
      const hit = !q || r.dataset.q.includes(q);
      r.hidden = !hit;
      if (hit) hits++;
    });
    g.hidden = hits === 0;
    g.open = q ? hits > 0 : shown.has(g.dataset.group);
  });
}

function cbLibWire(box, client, id) {
  box.addEventListener("toggle", () => CB_LIB_OPEN.set(id, box.open));   // "toggle" does not bubble
  box.querySelectorAll(".cb-lib-group").forEach((g) => g.addEventListener("toggle", () => {
    if ((CB_LIB_Q.get(id) || "").trim()) return;   // a filter opens and shuts groups itself — not a choice to keep
    const s = CB_LIB_GROUPS.get(id) || new Set();
    if (g.open) s.add(g.dataset.group); else s.delete(g.dataset.group);
    CB_LIB_GROUPS.set(id, s);
  }));
  box.querySelector("#cb-lib-retry")?.addEventListener("click", () => {
    CB_LIB.delete(id);
    cbLibRepaint(client, id);                        // "Loading the library…"
    cbLibEnsure(client, id, true);
  });
  const q = box.querySelector("#cb-lib-q");
  q?.addEventListener("input", () => { CB_LIB_Q.set(id, q.value); cbLibFilter(box, id); });
  box.querySelectorAll(".cb-lib-add").forEach((b) => b.addEventListener("click", () =>
    cbLibAdd(client, id, [b.dataset.fid], b.dataset.group, "one")));
  box.querySelectorAll(".cb-lib-all").forEach((b) => b.addEventListener("click", () => {
    const g = CB_LIB.get(id)?.groups?.find((x) => x.c.id === b.dataset.group);
    if (g) cbLibAdd(client, id, g.formats.map((f) => f.id), g.c.id, "all");
  }));
}

/** After an add the pressed button is gone: move to the next Add in that group, else the group, else the
    library — unless the user has already put focus somewhere else. */
function cbLibFocusAfter(groupId, fid) {
  const box = document.getElementById("cb-lib");
  const a = document.activeElement;
  if (!box || (a && a !== document.body && !box.contains(a))) return;
  const g = [...box.querySelectorAll(".cb-lib-group")].find((x) => x.dataset.group === groupId);
  const rows = g ? [...g.querySelectorAll(".cb-lib-row:not([hidden])")] : [];
  const at = fid ? rows.findIndex((r) => r.dataset.fid === fid) : -1;
  const order = at >= 0 ? [...rows.slice(at + 1), ...rows.slice(0, at)] : rows;
  const next = order.map((r) => r.querySelector(".cb-lib-add:not([disabled])")).find(Boolean);
  (next || g?.querySelector("summary") || box.querySelector("summary"))?.focus({ preventScroll: true });
}

/** Called by renderCampaignView after every full render. */
function cbLibWireView(host, client, id) {
  const box = document.getElementById("cb-lib");
  if (box) cbLibWire(box, client, id);
  document.getElementById("cb-copy-new")?.addEventListener("click", () => cbCopyToNewBrief(client, id));
  cbLibEnsure(client, id);
}

/** Appends new format cards to #cb-grid without touching any other card. */
function cbAppendCards(id, newIds) {
  const rec = CB_CACHE.get(id);
  const grid = document.getElementById("cb-grid");
  if (!rec || !grid) return;
  grid.querySelector(":scope > .empty")?.remove();
  const before = [...grid.querySelectorAll(":scope > .cb-format")];
  const prevLast = before[before.length - 1];
  const formats = cbSorted(rec);
  for (const fid of newIds) {
    const i = formats.findIndex((f) => f.id === fid);
    if (i < 0 || document.getElementById(`cb-f-${fid}`)) continue;
    const tpl = document.createElement("template");
    tpl.innerHTML = cbCardHtml(formats[i], i, formats.length).trim();
    const card = tpl.content.firstElementChild;
    grid.append(card);
    cbBindCard(card, id);
    cbWireGrow(card);
  }
  // The card that was last can move down now (its edit form keeps the arrow off — cbCardHtml).
  const down = prevLast?.querySelector(".cb-down");
  if (down && !CB_EDITING.has(prevLast.dataset.fid)) down.disabled = false;
}

function cbLibAfterAdd(client, id, newIds) {
  if (newIds.length) {
    cbAppendCards(id, newIds);
    bfRepaint("campaign", id);         // the new cards' beat-file rows (bfbPaint) and the files block's "on … beat" lines
  }
  cbPaintSummary(id);
  cbLibRepaint(client, id);
  if (!newIds.length) return;
  CB_PENDING = true;   // the add box's numbering and "up to N more" catch up in one full repaint…
  const playing = [...document.querySelectorAll("#cb-grid video")].some((v) => !v.paused);
  if (!playing) cbFlushPending(id);   // …now if nothing is open, else when the open editor closes
}

const CB_PLACES_LOST = "Couldn't copy which beats its files sit on — put them back with + Add file under each beat.";
const CB_IMGS_LOST = "Couldn't point the copied notes at their copied images — add them again in each format's editor.";

function cbLibResult({ mode, title, from, n, files, req, skipped, placesLost, imgsLost }) {
  const bits = [];
  if (!n && !files.copied && !req) {
    bits.push(skipped.full ? `This brief holds ${CB_MAX_FORMATS} formats — delete one to add another.`
      : "Nothing to add — it's all in this brief already.");
  } else if (mode === "one" && n === 1) {
    bits.push(`Added “${title}”${files.copied ? ` with ${cbPlural(files.copied, "file", "files")}` : ""} — ready, nothing regenerated.`);
  } else {
    bits.push(`Added ${cbPlural(n, "format", "formats")}${files.copied ? ` and ${cbPlural(files.copied, "file", "files")}` : ""}`
      + ` from ${from}${req === "req" ? ", plus its campaign requirements" : ""} — ready, nothing regenerated.`);
  }
  if (n && skipped.full) bits.push(`${cbPlural(skipped.full, "format", "formats")} didn't fit — a brief holds ${CB_MAX_FORMATS}.`);
  if (skipped.notReady) bits.push(`${cbPlural(skipped.notReady, "format isn't", "formats aren't")} ready any more — skipped.`);
  if (files.failed.length) bits.push(`Not copied: ${files.failed.map((x) => `${x.name} (${x.why})`).join("; ")}.`);
  if (placesLost) bits.push(CB_PLACES_LOST);
  if (imgsLost) bits.push(CB_IMGS_LOST);
  const bad = files.failed.length > 0 || skipped.full > 0 || !!placesLost || !!imgsLost || (!n && !files.copied && !req);
  return { text: bits.join(" "), tone: bad ? "bad" : "good", sticky: bad };
}

/** mode "one": fids = [one source format]; mode "all": every format of that source brief. Order: formats,
    then files, then placements (they need both the new format ids and the target's file rows). */
async function cbLibAdd(client, id, fids, groupId, mode) {
  const rec = CB_CACHE.get(id);
  const g = CB_LIB.get(id)?.groups?.find((x) => x.c.id === groupId);
  if (!rec || !g || CB_LIB_BUSY || !fids.length) return;
  const room = CB_MAX_FORMATS - rec.formats.length;
  if (room <= 0) {
    cbMsg(document.getElementById("cb-lib-msg"), `This brief holds ${CB_MAX_FORMATS} formats — delete one to add another.`, "bad", true);
    return;
  }
  const title = cbLibTitle(g.formats.find((f) => f.id === fids[0]) || {});
  CB_LIB_BUSY = true;
  cbLibRepaint(client, id);                          // every Add disabled while this runs
  let out = null;                                    // said AFTER the last repaint (a repaint rebuilds #cb-lib-msg)
  let newIds = [];
  try {
    const startPos = rec.formats.reduce((m, f) => Math.max(m, f.position ?? 0), -1) + 1;
    let res;
    try {
      res = await cbCopyFormats(id, fids, { startPos, room, here: cbLibHere(id) });
    } catch (ex) {
      out = { text: cbErrorSentence(ex, "copy formats into"), tone: "bad", sticky: true };
      return;
    }
    // The formats are in: cache first, so they show whatever happens to the files.
    const cur = CB_CACHE.get(id);
    if (cur) for (const f of res.added) if (!cur.formats.some((x) => x.id === f.id)) cur.formats.push(f);
    newIds = res.added.map((f) => f.id);
    const places = g.files.length ? await cbSourcePlaces(g.files) : { rows: [], skip: null };
    // One format's Add carries the files placed on its beats AND the images in its notes.
    const noteIds = new Set(res.pairs.flatMap((p) => cbNoteImgRefs(p.from.beat_notes).map((m) => m.id)));
    const srcFiles = mode === "all" ? g.files
      : [...new Set([...cbPlacedFiles(g.files, places, res.pairs.map((p) => p.from.id)), ...g.files.filter((x) => noteIds.has(x.id))])];
    let files = { copied: 0, here: 0, failed: [], map: new Map() };
    if (srcFiles.length) files = await bfCopyFiles(srcFiles, id);
    const placed = await cbCopyPlacements(res.pairs, files.map, id, places);
    const imged = await cbCopyNoteImgs(res.pairs, files.map);   // the copies' notes point at the copied images
    const req = mode === "all" ? await cbFillBriefFields(id, g.c) : false;
    out = cbLibResult({ mode, title, from: g.c.name || "Untitled brief", n: res.added.length, files, req,
      skipped: res.skipped, placesLost: places.skip === "error" || placed.failed, imgsLost: imged.failed });
  } finally {
    CB_LIB_BUSY = false;
    for (const k of [...CB_LIB.keys()]) if (k !== id) CB_LIB.delete(k);   // other briefs' libraries now count stale
    CB_LISTS.delete(client.id);                                          // the client page's per-brief counts too
    if (CAMPAIGN_VIEW?.id === id) {
      cbLibAfterAdd(client, id, newIds);
      if (out) cbMsg(document.getElementById("cb-lib-msg"), out.text, out.tone, out.sticky);
      cbLibFocusAfter(groupId, mode === "one" ? fids[0] : null);
    }
  }
}

/** One click: a new campaign brief for the same client, pre-filled from this one — every READY format as a
    ready copy, every file as new bytes, every placement on the copied formats, and the requirements,
    internal notes and brand context — then open it. Names it with the next free number ("Week 1" ->
    "Week 2"), else "Brief N". */
async function cbCopyToNewBrief(client, id) {
  const rec = CB_CACHE.get(id);
  const vmsg = () => document.getElementById("cb-view-msg");
  if (!rec || CB_COPYING) return;
  if (cbEditorBusy()) { cbMsg(vmsg(), "Save or cancel the open edit first — the copy takes what's saved.", "bad", true); return; }
  const ready = cbSorted(rec).filter((f) => f.status === "done").map((f) => f.id);
  if (!ready.length) { cbMsg(vmsg(), "No format is ready yet.", "bad", true); return; }
  CB_COPYING = true;
  const btn = document.getElementById("cb-copy-new");
  const face = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = "Copying…"; }
  const fail = (text) => {
    CB_COPYING = false;
    if (btn?.isConnected) { btn.disabled = false; btn.textContent = face; }
    cbMsg(vmsg(), text, "bad", true);
  };
  const src = rec.campaign;
  if (!CB_LISTS.get(client.id)?.rows) await cbListCampaigns(client.id).catch(() => {});
  const names = new Set((CB_LISTS.get(client.id)?.rows || []).map((r) => r.name));
  let name = cbNextBriefName(client);
  const m = /^(.*?)(\d+)\s*$/.exec(src.name || "");
  if (m) { let k = Number(m[2]) + 1; while (names.has(`${m[1]}${k}`)) k++; name = `${m[1]}${k}`; }
  let nid;
  try {
    const made = await sbFetch("/rest/v1/lynxr_campaigns?select=id", {
      method: "POST", headers: { Prefer: "return=representation" },
      body: JSON.stringify({ client_id: client.id, name, instructions: src.instructions || "",
        internal_notes: src.internal_notes || "", brand_context: src.brand_context || {}, created_by: SB_EMAIL || "" }),
    });
    nid = made[0].id;
  } catch (ex) { fail(cbErrorSentence(ex, "create")); return; }
  let res;
  try {
    res = await cbCopyFormats(nid, ready, { startPos: 0, room: CB_MAX_FORMATS, here: new Set() });
  } catch (ex) {
    await cbDeleteCampaign(nid).catch(() => {});   // never leave an empty half-made brief behind
    fail(cbErrorSentence(ex, "copy formats into"));
    return;
  }
  await bfEnsure("campaign", id, null, true);
  const srcFiles = BF_FILES.get(agSentKey("campaign", id))?.rows || [];
  const places = srcFiles.length ? await cbSourcePlaces(srcFiles) : { rows: [], skip: null };
  const files = await bfCopyFiles(srcFiles, nid);
  const placed = await cbCopyPlacements(res.pairs, files.map, nid, places);
  const imged = await cbCopyNoteImgs(res.pairs, files.map);   // the copies' notes point at the copied images
  await cbLoadCampaign(nid).catch(() => {});        // open on real rows; renderCampaignView loads it if this failed
  await agEnsureSent("campaign", nid);              // pre-warm AG_SENT: renderCampaignView's own call would
                                                      // otherwise still be in flight on a brand-new id and its
                                                      // completion would renderBriefsKeepScroll() over this
                                                      // function's own result message below
  CB_COPYING = false;
  CB_LISTS.delete(client.id);
  CB_LIB.clear();
  CAMPAIGN_VIEW = { id: nid }; BRIEF_VIEW = null;
  renderBriefs();
  window.scrollTo({ top: 0 });
  const left = rec.formats.length - res.added.length;
  const lost = places.skip === "error" || placed.failed;
  const bits = [`${name} is ready — copied from ${src.name || "Untitled brief"}: ${cbPlural(res.added.length, "format", "formats")}`
    + `${files.copied ? `, ${cbPlural(files.copied, "file", "files")}` : ""}`
    + `${String(src.instructions || "").trim() ? " and the campaign requirements" : ""}. Nothing was regenerated.`];
  if (left) bits.push(`${cbPlural(left, "format", "formats")} still generating or failed — not copied.`);
  if (files.failed.length) bits.push(`Not copied: ${files.failed.map((x) => `${x.name} (${x.why})`).join("; ")}.`);
  if (lost) bits.push(CB_PLACES_LOST);
  if (imged.failed) bits.push(CB_IMGS_LOST);
  const bad = files.failed.length > 0 || lost || imged.failed;
  cbMsg(document.getElementById("cb-view-msg"), bits.join(" "), bad ? "bad" : "good", bad);
}

/** Where the SOURCE brief's files sit on beats: rows of lynxr_brief_file_beats (supabase/brief_file_beats.sql,
    ~/.claude/plans/brief-files-at-beats.md), read by file id — the same query bfPlacesEnsure makes, but for a
    brief that may not be on screen. { rows, skip }: skip "missing" = that SQL isn't run yet, so copies carry no
    placements and say nothing about it; skip "error" = couldn't read them, and the result message says so. */
async function cbSourcePlaces(srcFiles) {
  const ids = srcFiles.map((f) => f.id).filter(Boolean);
  if (!ids.length) return { rows: [], skip: null };
  try {
    const rows = await sbFetch(`/rest/v1/lynxr_brief_file_beats?file_id=in.(${ids.map(encodeURIComponent).join(",")})`
      + `&select=id,file_id,format_id,beat,sigs&order=placed_at.asc`);
    return { rows: Array.isArray(rows) ? rows : [], skip: null };
  } catch (ex) {
    return { rows: [], skip: cbError(ex) === "missing" ? "missing" : "error" };
  }
}

/** The files a single Add carries: those placed on a beat of one of these source formats. Without placements
    (not installed, unreadable, none) nothing ties a file to a format, so a single Add carries none. */
function cbPlacedFiles(srcFiles, places, fromIds) {
  const want = new Set(fromIds.map(String));
  const ids = new Set(places.rows.filter((p) => want.has(String(p.format_id))).map((p) => p.file_id));
  return srcFiles.filter((f) => ids.has(f.id));
}

/** Re-creates the source's placements on the copies: target file row, new format id, SAME beat index, SAME
    fingerprints. The beats were copied word for word, so each file lands on the same beat — and a placement
    that was "beat changed" on the source stays flagged on the copy, exactly as it was. A placement whose file
    didn't copy is dropped (that file is named in the result). The new rows join the target's cached
    placements, then bfRepaint redraws the files block and the rows under the beats — never the viewer.
    Returns { copied, failed }. */
async function cbCopyPlacements(pairs, fileMap, targetId, places) {
  const out = { copied: 0, failed: false };
  if (!places || places.skip || !places.rows.length || !pairs.length) return out;
  const toOf = new Map(pairs.map((p) => [String(p.from.id), String(p.to.id)]));
  const body = [];
  for (const p of places.rows) {
    const formatId = toOf.get(String(p.format_id));
    const file = fileMap.get(p.file_id);
    if (!formatId || !file) continue;
    body.push({ file_id: file.id, format_id: formatId, beat: Number(p.beat) || 0, sigs: Array.isArray(p.sigs) ? p.sigs : [] });
  }
  if (!body.length) return out;
  const key = agSentKey("campaign", targetId);
  try {
    const rows = await sbFetch("/rest/v1/lynxr_brief_file_beats?select=id,file_id,format_id,beat,sigs", {
      method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(body),
    });
    out.copied = Array.isArray(rows) ? rows.length : 0;
    const pl = BF_PLACES.get(key);
    if (pl && !pl.error && Array.isArray(rows)) pl.rows.push(...rows);
    else await bfPlacesEnsure("campaign", targetId, null, true);   // not loaded yet (a brand-new brief): read them
  } catch {
    out.failed = true;
  }
  bfRepaint("campaign", targetId);
  return out;
}

// ---------- Download PDF ----------
// "Copy brief" and "Download PDF" left the campaign view on 2026-09-23 (owner: "remove this" —
// both). Download PDF came BACK on 2026-09-25 (owner: "bring back the download as pdf option"),
// restored exactly as it was before commit 5cc5260; Copy brief stays gone, so campaignDocText
// (above) is still unreferenced. The PDF prints campaignDocHtml: done formats only, never an
// agency-only field.

/** "<campaign name> — brief", minus anything a filesystem refuses
    (\\ / : * ? " < > | and control characters) and trailing dots/spaces. */
function cbPdfTitle(name) {
  const clean = String(name || "").replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ").trim().replace(/[. ]+$/, "").slice(0, 120).trim();
  return `${clean || "Campaign"} — brief`;
}

let CB_PDF_BUSY = false;
/** Print only the creator document: a detached #cb-print node plus
    body.cb-printing, which the @media print rules in app.css ("Download PDF") use
    to hide everything else. Cleaned up on afterprint. Note images are signed, loaded and decoded first
    (cbNoteImgPdf) so the print dialog has them; the button says "Preparing…" meanwhile. */
async function cbSavePdf(id, client) {
  const rec = CB_CACHE.get(id);
  if (!rec || CB_PDF_BUSY) return;
  CB_PDF_BUSY = true;
  try {
    document.getElementById("cb-print")?.remove();
    const node = document.createElement("div");
    node.id = "cb-print";
    node.innerHTML = campaignDocHtml(rec.campaign, cbSorted(rec), client);
    document.body.appendChild(node);
    const imgs = [...node.querySelectorAll("img[data-pdf-path]")];
    if (imgs.length) {
      const btn = document.getElementById("cb-pdf");
      const face = btn?.textContent;
      if (btn) { btn.disabled = true; btn.textContent = "Preparing…"; }
      await cbNoteImgPdf(imgs);
      if (btn?.isConnected) { btn.disabled = false; btn.textContent = face; }
    }
    document.body.classList.add("cb-printing");
    const oldTitle = document.title;
    // Chrome's Save as PDF takes its default filename from the title.
    document.title = cbPdfTitle(rec.campaign.name);
    window.addEventListener("afterprint", () => {
      node.remove();
      document.body.classList.remove("cb-printing");
      document.title = oldTitle;
    }, { once: true });
    window.print();
  } finally {
    CB_PDF_BUSY = false;
  }
}

// ---------- Ops ----------
/* IS ANYTHING LATE, IS ANYTHING BROKEN, WHAT IS IT COSTING.

   Two reads, both plain PostgREST selects behind is_staff():
     lynxr_ops    — the watchdog's alarm latch, its heartbeats, and the
                    ops.snapshot row it writes at the end of every completed
                    check. `staff read ops` is applied (supabase/ops_table.sql).
     lynxr_costs  — one row per model per pass, written by
                    process_adaptations.record_cost(). `staff read costs` comes
                    from supabase/costs_table.sql, an owner action.

   NO CREATOR DATA IS READ HERE AT ALL, which is why this needs none of the
   security definer machinery supabase/usage_overview.sql needs.

   READ-ONLY, and not merely by convention: neither table has an insert, update
   or delete policy. Do not add a clear-alarm or retry button — the watchdog
   owns alarm state, and two systems deciding what "open" means is how a
   dashboard starts lying. */
let OPS = null;             // { ops: {key: {value, updated_at}}, costs: [...] }
let OPS_STATE = "idle";     // idle | loading | ready | error
let OPS_ERR = "";
let OPS_AT = 0;             // when the current OPS was fetched
const OPS_STALE_MS = 60_000;
const OPS_COST_DAYS = 30;
const OPS_SPEND_DAYS = 14;

async function fetchOps() {
  OPS_STATE = "loading";
  renderOps();
  try {
    const since = new Date(Date.now() - OPS_COST_DAYS * 86400000).toISOString();
    const [opsRows, costRows] = await Promise.all([
      // The whole table: heartbeats, digest.last, ops.snapshot, cost.apify and
      // one row per open alarm. Under a dozen rows by construction.
      sbFetch("/rest/v1/lynxr_ops?select=key,value,updated_at"),
      sbFetch("/rest/v1/lynxr_costs?select=at,model,usd,ok,price_rev"
        + `&at=gte.${encodeURIComponent(since)}&order=at.desc&limit=5000`),
    ]);
    const byKey = {};
    for (const r of opsRows || []) byKey[r.key] = { value: r.value || {}, updated_at: r.updated_at };
    OPS = { ops: byKey, costs: costRows || [] };
    OPS_AT = Date.now();
    OPS_STATE = "ready";
  } catch (ex) {
    OPS = null;
    OPS_ERR = (ex && ex.message) || "";
    OPS_STATE = "error";
  }
  renderOps();
}

function ensureOps() {
  if (OPS_STATE === "loading") return;
  if (OPS_STATE === "idle" || Date.now() - OPS_AT > OPS_STALE_MS) fetchOps();
}

function initOpsUi() {
  // Two buttons, one handler. The section Refresh below is unchanged; the hero
  // needs its own because it is now the only thing on screen and a first screen
  // you cannot re-read is a worse dashboard than a duplicated control.
  document.getElementById("ops-refresh")?.addEventListener("click", fetchOps);
  document.getElementById("ops-hero-refresh")?.addEventListener("click", fetchOps);
}

/** Three causes, three different fixes, and "no data" is none of them — that
    case (an empty lynxr_ops, or an empty lynxr_costs beside a non-empty
    lynxr_ops) is handled where the data is read, not here, because "no rows"
    reads as a genuinely different situation from each of the three below. */
function opsErrorKind(m) {
  if (/PGRST205|Could not find the table|schema cache/i.test(m)) {
    return {
      title: "The cost table is not installed.",
      fix: "Run supabase/costs_table.sql in the Supabase SQL editor, then reload.",
      fixHtml: `Run <code>supabase/costs_table.sql</code> in the Supabase SQL editor,
         then reload.`,
    };
  }
  if (/^401|^403|JWT|not authorized/i.test(m)) {
    return {
      title: "This account is not staff.",
      fix: "lynxr_ops and lynxr_costs are gated on is_staff().",
      fixHtml: `<code>lynxr_ops</code> and <code>lynxr_costs</code> are gated on
         <code>is_staff()</code>.`,
    };
  }
  return {
    title: "Could not load ops.",
    fix: "Check your connection and press Refresh.",
    fixHtml: "Check your connection and press Refresh.",
  };
}

/* One sentence per cause, in two renderings, from ONE decision — because the
   Issues tile on the first screen has to say the same thing as the panel below
   it, and the panel is off-screen when the tile is read. `fix` is the plain
   sentence for the tile; `fixHtml` is the same words with the <code> spans the
   panel has always had. Change a cause here and both move together. */
function opsErrorHtml(m) {
  const k = opsErrorKind(m);
  return `<div class="empty">
    <p><strong>${k.title}</strong></p>
    <p>${k.fixHtml}</p></div>`;
}

/** The state machine. loading/error/ready mirror SOURCES_STATE exactly, for
    the same reason: a look-when-I-want panel has to say plainly which of the
    three it is in, because an empty table and a blocked read look identical
    in the DOM otherwise. */
function renderOps() {
  const alarmsHost = document.getElementById("ops-alarms");
  const at = document.getElementById("ops-at");
  if (!alarmsHost) return;

  // The two hero tiles are painted in EVERY branch, including the two that
  // return early below. They are the whole first screen now, so a branch that
  // left them holding the last good fetch would be exactly the "all good" over
  // a failed query that this panel is built not to say — and worse than before,
  // because the contradiction underneath is off-screen.
  renderOpsHero();

  if (OPS_STATE === "loading") {
    alarmsHost.innerHTML = `<p class="bp-hint">Reading ops…</p>`;
    return;
  }
  if (OPS_STATE === "error" || !OPS) {
    alarmsHost.innerHTML = opsErrorHtml(OPS_ERR);
    // A stale render must never sit above an error — clear every other
    // section rather than leaving whatever the last good fetch painted.
    for (const id of ["ops-late", "ops-running", "ops-stats", "ops-spend", "ops-spend-note", "ops-fixed", "ops-fixer"]) {
      const el = document.getElementById(id);
      if (el) el.innerHTML = "";
    }
    if (at) at.textContent = "";
    return;
  }

  renderOpsAlarms();
  renderOpsFixer();
  renderOpsLate();
  renderOpsRunning();
  renderOpsStats();
  renderOpsSpend();
  renderOpsFixed();

  const snapshot = OPS.ops["ops.snapshot"]?.value;
  if (at) at.textContent = snapshot ? agoLabel(snapshot.at) : "never checked";
}

function renderOpsAlarms() {
  const host = document.getElementById("ops-alarms");
  if (!host) return;

  // AN EMPTY lynxr_ops IS ALMOST CERTAINLY THE POLICY, NOT AN EMPTY TABLE —
  // same reasoning as renderSources(). The watchdog has written a heartbeat
  // every minute since day one; a signed-in staff browser getting [] back
  // means supabase/ops_table.sql's staff-read policy probably is not applied.
  if (!Object.keys(OPS.ops).length) {
    host.innerHTML = `<div class="empty">
      <p><strong>No ops data readable.</strong></p>
      <p>If you expected rows, the staff read policy is probably not applied yet:
         run <code>supabase/ops_table.sql</code> in the Supabase SQL editor,
         then reload.</p></div>`;
    return;
  }

  const snapEntry = OPS.ops["ops.snapshot"];
  if (!snapEntry) {
    host.innerHTML = `<div class="empty">
      <p><strong>No check has completed yet.</strong></p>
      <p>The worker has not picked up the deploy that writes
         <code>ops.snapshot</code>. It runs every ~120 seconds once it does.</p></div>`;
    return;
  }
  const snapshot = snapEntry.value || {};
  const alarms = [...(snapshot.alarms || [])].sort((a, b) => (b.priority || 0) - (a.priority || 0));

  // See opsFreshness() for why a fresh heartbeat beside a stale snapshot is not
  // an all-clear. Read from there rather than recomputed, so the Issues tile on
  // the first screen and this panel can never disagree about it.
  const fresh = opsFreshness();
  const freshness = fresh.stale ? `<p class="bp-hint bad">${escapeHtml(fresh.text)}</p>` : "";

  if (!alarms.length) {
    host.innerHTML = freshness + `<p class="bp-hint">Nothing is broken. Last full check
      ${escapeHtml(agoLabel(snapshot.at))} by the ${escapeHtml(snapshot.role || "")} checker.</p>`
      + `<p class="bp-hint">${escapeHtml(opsCanaryText())}</p>`;
    return;
  }

  const rows = alarms.map((a) => {
    const latch = OPS.ops["alarm." + a.key];
    const openFor = latch
      ? escapeHtml(agoLabel(latch.value?.opened_at))
        + (latch.value?.reminders > 0 ? ` · ${fmt(latch.value.reminders)} reminders` : "")
      : "—";
    return `<tr>
      <td>${escapeHtml(a.key)}<br>${escapeHtml(a.title)}</td>
      <td>${a.page ? `<span class="chip bad">pages</span>` : `<span class="chip">quiet</span>`}
        <span class="chip">p${escapeHtml(String(a.priority))}</span></td>
      <td>${openFor}</td>
      <td class="dim">${escapeHtml(a.body)}</td>
    </tr>`;
  }).join("");

  host.innerHTML = freshness + `<div class="table-wrap"><table>
    <thead><tr><th>alarm</th><th>state</th><th>open for</th><th>detail</th></tr></thead>
    <tbody>${rows}</tbody></table></div>`;
}

/** "What the fixer did": the lynxr_ops `fixer.act.*` rows pipeline/fixer.py writes
    (one per action it took or declined to take) and the `fixer.pause` state.
    Reads the same OPS object as every other Ops section and fetches nothing.
    A pull-request link renders only when it is exactly a lynxr pull-request URL,
    so a row can never put another destination on the page. */
function renderOpsFixer() {
  const host = document.getElementById("ops-fixer");
  const pill = document.getElementById("ops-fixer-state");
  if (!host) return;
  const pause = OPS.ops["fixer.pause"]?.value || {};
  const until = pause.until ? new Date(pause.until) : null;
  const paused = !!pause.off || (until && until.getTime() > Date.now());
  if (pill) pill.textContent = paused ? (pause.off ? "paused" : `paused until ${until.toLocaleString()}`) : "on";
  const rows = Object.entries(OPS.ops)
    .filter(([k]) => k.startsWith("fixer.act."))
    .map(([, e]) => e.value || {})
    .sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")))
    .slice(0, 30);
  if (!rows.length) { host.innerHTML = `<p class="bp-hint">The fixer has not acted yet.</p>`; return; }
  const PR = /^https:\/\/github\.com\/lynxrio\/lynxr\/pull\/\d+$/;
  const tone = (o) => (["verified", "done", "pr", "no-change"].includes(o) ? " good"
    : ["unverified", "failed", "brain-failed", "pr-failed"].includes(o) ? " bad" : "");
  host.innerHTML = `<div class="table-wrap"><table>
    <thead><tr><th>when</th><th>incident</th><th>what it did</th><th>result</th><th>detail</th></tr></thead>
    <tbody>${rows.map((r) => `<tr>
      <td>${escapeHtml(agoLabel(r.at))}</td>
      <td>${escapeHtml(String(r.incident || ""))}<br><span class="chip">tier ${escapeHtml(String(r.tier ?? "?"))}</span></td>
      <td>${escapeHtml(String(r.action || ""))}</td>
      <td><span class="chip${tone(r.outcome)}">${escapeHtml(String(r.outcome || ""))}</span></td>
      <td class="dim">${escapeHtml(String(r.detail || ""))}${PR.test(String(r.pr || ""))
        ? ` <a href="${escapeHtml(r.pr)}" target="_blank" rel="noopener noreferrer">pull request</a>` : ""}</td>
    </tr>`).join("")}</tbody></table></div>`;
}

function renderOpsLate() {
  const host = document.getElementById("ops-late");
  if (!host) return;
  const snapshot = OPS.ops["ops.snapshot"]?.value;
  if (!snapshot) { host.innerHTML = ""; return; }

  // The `inflight:` family is what watchdog.check_all() already decided is
  // late, against INFLIGHT_SLA — read straight off the snapshot, never
  // re-derived, so this can never disagree with the pager.
  const sla = Math.round((snapshot.inflight_sla_s || 0) / 60);
  const inflight = (snapshot.alarms || []).filter((a) => (a.key || "").startsWith("inflight:"));

  if (!inflight.length) {
    host.innerHTML = `<p class="bp-hint">No paste has been in flight longer than ${sla} minutes.</p>`;
    return;
  }
  const many = inflight.find((a) => a.key === "inflight:many");
  if (many) {
    host.innerHTML = `<p class="bp-hint">${escapeHtml(many.title)}</p>`;
    return;
  }
  host.innerHTML = inflight
    .map((a) => `<p class="bp-hint">${escapeHtml(a.key)} · ${escapeHtml(a.body)}</p>`)
    .join("");
}

function renderOpsRunning() {
  const host = document.getElementById("ops-running");
  if (!host) return;
  const now = Date.now();
  const hb = OPS.ops["worker.heartbeat"];
  const fb = OPS.ops["fallback.heartbeat"];
  const snap = OPS.ops["ops.snapshot"];
  const digest = OPS.ops["digest.last"];

  // Budgets read off pipeline/watchdog.py's own thresholds — WORKER_DOWN_MINUTES
  // = 5, FALLBACK_COVER_MINUTES = 15 — so this table can't relabel "fresh"
  // differently from the checker that decides it.
  const rows = [
    ["Fly worker", hb?.updated_at, 5],
    ["GitHub fallback", fb?.updated_at, 15],
    ["Last full check", snap?.value?.at, 10],
  ].map(([what, iso, budgetMin]) => {
    if (!iso) return `<tr><td>${escapeHtml(what)}</td><td class="dim">—</td>
      <td><span class="chip">never seen</span></td></tr>`;
    const ageMin = (now - new Date(iso).getTime()) / 60000;
    const chip = ageMin <= budgetMin ? `<span class="chip good">ok</span>` : `<span class="chip bad">stale</span>`;
    return `<tr><td>${escapeHtml(what)}</td><td>${escapeHtml(agoLabel(iso))}</td><td>${chip}</td></tr>`;
  }).join("");

  // The digest carries a calendar date, not a timestamp — "today or yesterday
  // (UTC)" is fresh, matching the 15:00 UTC cadence.
  const digestDate = digest?.value?.date;
  let digestRow;
  if (!digestDate) {
    digestRow = `<tr><td>Last daily digest</td><td class="dim">—</td>
      <td><span class="chip">never seen</span></td></tr>`;
  } else {
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(now - 86400000).toISOString().slice(0, 10);
    const fresh = digestDate === today || digestDate === yesterday;
    digestRow = `<tr><td>Last daily digest</td><td>${escapeHtml(digestDate)}</td>
      <td>${fresh ? `<span class="chip good">ok</span>` : `<span class="chip bad">stale</span>`}</td></tr>`;
  }

  host.innerHTML = `<div class="table-wrap"><table>
    <thead><tr><th>what</th><th>last seen</th><th>state</th></tr></thead>
    <tbody>${rows}${digestRow}</tbody></table></div>`;
}

/** Sums OPS.costs. A row with an EMPTY price_rev is a model with no price on
    file: its usd is a placeholder 0, NOT a measurement of zero, so it is
    counted separately and never added in. Money we did not measure must never
    render as $0 — PRICES' own comment says a stale number "reads as measured
    when it isn't", and an unmeasured one reads worse. */
function opsCostSummary() {
  const rows = OPS.costs || [];
  const byDay = new Map();
  let usd30 = 0, usdFail = 0, unpriced = 0, since = null;
  for (const r of rows) {
    const usd = Number(r.usd) || 0;
    const day = String(r.at || "").slice(0, 10);
    usd30 += usd;
    if (day) byDay.set(day, (byDay.get(day) || 0) + usd);
    if (r.ok === false) usdFail += usd;
    if (r.price_rev === "") unpriced++;
    if (day && (since === null || day < since)) since = day;
  }
  return { usd30, usdFail, passes: rows.length, unpriced, since, byDay };
}

// Matches pipeline/process_adaptations.py's PRICES_REV. NOT derived from the
// rows: an empty lynxr_costs would then render a blank provenance label,
// which is the one thing this panel cannot do. Change both together.
const PRICES_REV_LABEL = "2026-08-12";

/** THE OTHER EMPTY CASE: the read SUCCEEDED and came back with nothing.

    Reaching this branch is itself the proof that lynxr_costs exists and that
    this account can read it — a missing table throws PGRST205 and lands in
    opsErrorKind() instead, which is where the "run supabase/costs_table.sql"
    sentence belongs and where it is correct. Saying it here too cost the owner
    a real evening: he ran the SQL, saw this panel repeat that it might not be
    installed, and concluded the SQL had failed. Never restate a cause the code
    has already disproven by getting this far.

    WHERE THE ACTIVITY LINE COMES FROM, AND WHY NOT FROM THE OBVIOUS PLACE.
    lynxr_script_charges would date the last script exactly, and it is NOT
    readable here: supabase/allowance_ledger.sql gives it no policy for
    `authenticated` at all, service role only. Adding it to fetchOps() would
    return a silent [] from RLS and read as "no script has ever run", which is
    a worse lie than the one being fixed. The watchdog already counts that
    table with the service-role key and publishes the number as
    ops.snapshot.charges_24h, so the line is read from there and dated by the
    snapshot's own timestamp. Do not hard-code a date in here.

    Two renderings from one decision, same contract as opsErrorKind(): `fix` is
    the plain sentence the hero tile shows, `fixHtml` the same words with the
    <code> spans the panel has always had. */
function opsCostEmptyKind() {
  const snap = OPS?.ops?.["ops.snapshot"]?.value;
  const charged = Number(snap?.charges_24h);
  const title = "No cost rows in the last "
    + OPS_COST_DAYS + " days. The table is installed and waiting.";
  const lead = " answered this read, so it exists and this account can see it."
    + " A row is written when the worker finishes a script.";
  const leadTxt = "lynxr_costs" + lead;
  const leadHtml = "<code>lynxr_costs</code>" + lead;

  let when;
  if (!snap || !snap.at) {
    when = " No completed check has been written yet, so there is nothing here to"
      + " date the last script by.";
  } else if (Number.isFinite(charged) && charged > 0) {
    // Reported, not diagnosed. From the browser these two are indistinguishable:
    // a pass that predates the deploy carrying record_cost() legitimately wrote
    // nothing, and a current worker failing to write is a real fault. Naming
    // both is the honest reading; picking one would be the old bug again.
    when = " " + fmt(charged) + " script" + (charged === 1 ? " was" : "s were")
      + " charged in the 24 hours before the last check (" + agoLabel(snap.at)
      + "), and none recorded a cost. A pass that ran before the worker carrying"
      + " record_cost() was deployed writes no row; if it has been deployed"
      + " longer than that, the worker's log will say why.";
  } else {
    when = " No script has been charged in the 24 hours before the last check ("
      + agoLabel(snap.at) + "), so nothing has run for this to record.";
  }
  return { title, fix: leadTxt + when, fixHtml: leadHtml + when };
}

function renderOpsStats() {
  const host = document.getElementById("ops-stats");
  if (!host) return;
  const snapshot = OPS.ops["ops.snapshot"]?.value || {};

  // Ops itself demonstrably answered (renderOpsAlarms already ruled out an
  // unreadable lynxr_ops) and so did lynxr_costs — see opsCostEmptyKind(),
  // which is shared with the hero tile so the two cannot word this two ways.
  if (!(OPS.costs || []).length) {
    const k = opsCostEmptyKind();
    host.innerHTML = `<div class="empty">
      <p><strong>${escapeHtml(k.title)}</strong></p>
      <p>${k.fixHtml}</p></div>`;
    return;
  }

  const { usd30, usdFail, passes } = opsCostSummary();
  const apify = OPS.ops["cost.apify"]?.value;
  const cards = [
    ["Model spend, 30d", usd30, (v) => "$" + Number(v).toFixed(2),
      "measured · list prices " + PRICES_REV_LABEL],
    ["Apify this month", apify ? apify.spent_usd : null,
      apify ? (v) => "$" + Number(v).toFixed(2) : () => "—",
      apify ? "of $" + apify.breaker_usd + " before the breaker" : "meter not configured"],
    ["Scripts charged, 24h", snapshot.charges_24h ?? 0, (v) => fmt(Math.round(v)),
      "cap " + fmt(snapshot.daily_script_cap ?? 0)],
    ["Spent on failures, 30d", usdFail, (v) => "$" + Number(v).toFixed(2),
      `${fmt(passes)} passes recorded`],
  ];
  host.innerHTML = cards.map(([label, , , sub]) => `
    <div class="stat"><div class="label">${escapeHtml(label)}</div><div class="value"></div>
      <div class="sub">${escapeHtml(sub)}</div></div>`).join("");
  host.querySelectorAll(".value").forEach((el, i) =>
    animateCount(el, cards[i][1] ?? NaN, cards[i][2]));
}

function renderOpsSpend() {
  const noteEl = document.getElementById("ops-spend-note");
  const { unpriced, since, byDay } = opsCostSummary();

  // Fourteen UTC days including empty ones — a day with no spend is
  // information, not a gap. renderBars, not a new chart: it already draws
  // through CSSOM (a style="" attribute is silently dropped by the strict CSP,
  // which shipped invisible bar charts here once) and it already has the
  // setTimeout reflow dance that exists because rAF never fires in a hidden tab
  // — and #panel-ops IS hidden until its tab is activated.
  const days = [];
  for (let i = OPS_SPEND_DAYS - 1; i >= 0; i--) {
    days.push(new Date(Date.now() - i * 86400000).toISOString().slice(0, 10));
  }
  const pairs = days.map((d) => [d.slice(5), byDay.get(d) || 0]);
  renderBars("ops-spend", pairs, OPS_SPEND_DAYS, null,
             { pct: false, format: (v) => "$" + Number(v).toFixed(2) });

  if (noteEl) {
    let note = `Measuring since ${since || "nothing recorded yet"}.`;
    if (unpriced > 0) {
      note += ` ${fmt(unpriced)} pass${unpriced === 1 ? "" : "es"} ran on a model with no`
        + ` price on file and ${unpriced === 1 ? "is" : "are"} not counted.`;
    }
    noteEl.textContent = note;
  }
}

/* NOT MEASURED. Typed in from an invoice, and only as good as its check date —
   which is why `checked` is rendered next to every figure. A null amount prints
   "— not entered" and is EXCLUDED from the total; inventing a plausible number
   here would be the exact failure this panel exists to avoid, because a guess
   sitting beside two measured figures reads as a third measured figure.

   To fill one in: set `usd`, set `checked` to today, and bump the ?v= stamp on
   all twelve pages. */
const FIXED_COSTS = [
  { name: "Fly — lynxr-worker", usd: null, checked: "",
    source: "1 machine, shared 2 vCPU / 4096 MB, iad, always on, plus a stopped standby (fly.toml)" },
  { name: "Supabase — esakjfogplfszievvabi", usd: null, checked: "",
    source: "plan not recorded in this repo" },
  { name: "Resend", usd: null, checked: "",
    source: "wait-list and transactional mail; plan not recorded in this repo" },
  { name: "lynxr.io", usd: null, checked: "",
    source: "annual registration — divide by 12" },
  { name: "GitHub Actions", usd: 0, checked: "2026-08-20",
    source: "free minutes on a public repo — see .github/workflows/adaptations.yml's header" },
];

function renderOpsFixed() {
  const host = document.getElementById("ops-fixed");
  if (!host) return;
  const rows = FIXED_COSTS.map((c) => `
    <tr><td>${escapeHtml(c.name)}</td>
      <td class="num">${c.usd == null ? "—" : "$" + Number(c.usd).toFixed(2)}</td>
      <td class="dim">${escapeHtml(c.checked || "—")}</td>
      <td class="dim">${escapeHtml(c.source)}</td></tr>`).join("");
  const entered = FIXED_COSTS.filter((c) => c.usd != null);
  const sum = entered.reduce((a, c) => a + Number(c.usd), 0);
  host.innerHTML = `<div class="table-wrap"><table>
    <thead><tr><th>what</th><th>$ per month</th><th>checked</th><th>what it is</th></tr></thead>
    <tbody>${rows}</tbody></table></div>
    <p class="bp-hint">${fmt(entered.length)} of ${fmt(FIXED_COSTS.length)} entered
      · $${sum.toFixed(2)} a month accounted for.</p>`;
}

/* ---------- Ops: the first screen ----------
   Owner, 2026-08-20, on the dashboard that shipped the day before: "for the
   dashboard just highlight the status of issues and costs", then "yes just show
   issues and costs and then when i scroll have the other details."

   So the two tiles below own the viewport on entry and the six detail sections
   start under the fold. NOTHING WAS DELETED to make room — every section, every
   degraded state and every provenance label above is untouched; this is put in
   front of them, not instead of them.

   THE TILES ARE NOT A SECOND SOURCE OF TRUTH, and that is the whole design:

     * opsIssuesState() runs the same four questions renderOpsAlarms() runs, in
       the same order — is the table readable, has a check ever completed, is
       that check current, what did it find — and reads the third from the one
       opsFreshness() the panel reads it from.
     * opsCostState() reads opsCostSummary() and FIXED_COSTS, the same two the
       panels below read; no figure is recomputed here.
     * renderOpsHero() is called from renderOps() only, in the same tick and off
       the same OPS object as the six sections. There is no timer, no partial
       update path, and no branch that repaints one without the other, so there
       is nothing for the two to drift on.

   WHY THAT IS WORTH THE PARAGRAPH. A tile reading "nothing is broken" over a
   panel reading "the query failed" was always worse than no tile. Now that the
   panel begins below the fold, a reader can be shown the reassuring half and
   never scroll far enough to find the contradiction. Every case where we cannot
   establish the state therefore says so, in words, on the first screen: an
   unreadable ops table, a check that has never completed, a check that has gone
   stale, and a missing cost table are four DIFFERENT sentences, none of them
   green.

   NO MOTION. These tiles repaint whenever the worker writes a number, which is
   the surface app.css's motion policy explicitly refuses — no animation, no
   transition, and deliberately no animateCount() on the figures either, unlike
   the .stat cards further down the panel. */

/** Is the watchdog's own picture current? Shared by the Issues tile and the
    Needs-attention panel so the two can never disagree.

    A stale snapshot beside a fresh worker.heartbeat means the worker is alive
    but the CHECKER is blind — the false all-clear the 2026-08-18 newline
    incident produced. beat() writes worker.heartbeat before anything is
    checked; ops.snapshot is written only by a run_once() that got all the way
    through, so the two staleness clocks answer different questions. The 10 and
    5 minute budgets are the ones renderOpsRunning() already labels rows with. */
function opsFreshness() {
  const snapshot = OPS?.ops?.["ops.snapshot"]?.value || {};
  const hbEntry = OPS?.ops?.["worker.heartbeat"];
  const hbAgeMin = hbEntry ? (Date.now() - new Date(hbEntry.updated_at).getTime()) / 60000 : Infinity;
  const snapAgeMin = (Date.now() - new Date(snapshot.at || 0).getTime()) / 60000;
  const stale = snapAgeMin > 10;
  return {
    snapAgeMin, hbAgeMin, stale,
    text: !stale
      ? ""
      : hbAgeMin < 5
        ? `The worker is alive but the checker has not completed a pass in `
          + `${Math.round(snapAgeMin)} min — this is not an all-clear.`
        : `Nothing has checked in for ${Math.round(snapAgeMin)} min.`,
  };
}

/** One sentence on when the script pipeline was last PROVEN to work. Reads
    lynxr_ops `canary.health` (written by pipeline/canary.py, which runs known-good
    public videos through the real script path while the Fly worker is idle).
    An all-clear should say that as well as "nothing alarmed": no alarm can also
    mean nothing has looked. Plain text; callers escape it. */
function opsCanaryText() {
  const v = OPS?.ops?.["canary.health"]?.value;
  if (!v || !v.at) return "The pipeline canary has not reported yet.";
  if (v.paused) return "The pipeline canary is paused.";
  const full = v.last_full_at ? ` Last run with the model ${agoLabel(v.last_full_at)}.` : " No run with the model yet.";
  return `Pipeline canary ${v.ok ? "passed" : "failed"} ${agoLabel(v.at)}.` + full;
}

/** The Issues tile's verdict, as data rather than markup. Four levels, and only
    one of them is reassuring:

      unknown — we could not establish the state. Never reads as green.
      clear   — a completed, CURRENT check found nothing.
      quiet   — open alarms, none of which ring a phone.
      paging  — at least one alarm the pager has already rung for.

    Severity is not flattened into a count: the watchdog's own `page` bit is
    what separates "a creator lost something" from "the daily digest will
    mention it", and the tile keeps that split in both the chips and the list. */
function opsIssuesState() {
  const unknown = (caveat) => ({
    level: "unknown", head: "Can't tell", chips: [{ text: "unknown", tone: "bad" }],
    why: "", caveat, rows: [],
  });

  if (OPS_STATE === "loading") {
    return { level: "unknown", head: "Reading…", chips: [], why: "", caveat: "", rows: [] };
  }
  if (OPS_STATE === "error" || !OPS) {
    // fetchOps() issues both reads in one Promise.all, so either one failing
    // discards both — including a cost-table error, which is why an issues
    // verdict is unavailable for a reason that sounds like it is about money.
    const k = opsErrorKind(OPS_ERR);
    return unknown(k.title + " " + k.fix
      + " Ops and costs are read together, so this left nothing to judge issues by either.");
  }
  // Same reading as renderOpsAlarms(): the watchdog has written a heartbeat
  // every minute since day one, so [] almost certainly means the staff read
  // policy is not applied — not that the table is genuinely empty.
  if (!Object.keys(OPS.ops).length) {
    return unknown("No ops data readable. If you expected rows, run "
      + "supabase/ops_table.sql in the Supabase SQL editor, then reload.");
  }
  const snapEntry = OPS.ops["ops.snapshot"];
  if (!snapEntry) {
    return unknown("No check has completed yet. The worker has not picked up the "
      + "deploy that writes ops.snapshot; it runs every ~120 seconds once it does.");
  }

  const snapshot = snapEntry.value || {};
  const fresh = opsFreshness();
  const alarms = [...(snapshot.alarms || [])].sort((a, b) => (b.priority || 0) - (a.priority || 0));
  const paging = alarms.filter((a) => a.page).length;
  const quiet = alarms.length - paging;

  // A STALE CHECK WITH AN EMPTY LIST IS THE ONE CASE THAT MUST NOT READ AS AN
  // ALL-CLEAR — the list is simply old news, and this is the shape the newline
  // incident produced. With alarms in it the list is still true (something WAS
  // found), so the count stands and the staleness rides along as a caveat.
  if (!alarms.length) {
    return fresh.stale ? unknown(fresh.text) : {
      level: "clear", head: "Nothing is broken",
      chips: [{ text: "all clear", tone: "good" }],
      why: `Last full check ${agoLabel(snapshot.at)} by the ${snapshot.role || "unnamed"} checker. ` + opsCanaryText(),
      caveat: "", rows: [],
      // What "nothing is broken" does and does not cover, said on the first
      // screen rather than left for the lede of a section below the fold.
      note: "This is the watchdog's whole last pass, paging alarms and"
        + " digest-only ones alike. The phone only rings for the first kind.",
    };
  }

  const chips = [];
  if (paging) chips.push({ text: `${fmt(paging)} paging`, tone: "bad" });
  if (quiet) chips.push({ text: `${fmt(quiet)} quiet`, tone: "" });
  return {
    level: paging ? "paging" : "quiet",
    head: `${fmt(alarms.length)} open issue${alarms.length === 1 ? "" : "s"}`,
    chips,
    why: paging
      ? "The pager has already rung for these."
      : "None of these ring a phone — the daily digest is where they get reported.",
    caveat: fresh.stale ? fresh.text : "",
    rows: alarms,
    note: "Read straight off the watchdog's own latch, not re-derived here."
      + " Nothing on this page can clear an alarm or retry a job — the watchdog owns that.",
  };
}

/** Rising or not, across the two 7-day windows the measurement actually covers.
    Says "not enough history" rather than a percentage when the earlier window
    starts before the first recorded row: a percentage computed against days
    that were never measured would read as a fall from a number that never
    existed, which is the same lie as presenting an estimate as a measurement. */
function opsSpendTrend(byDay, since) {
  const day = (i) => new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
  let recent = 0, prior = 0;
  for (let i = 0; i < 7; i++) recent += byDay.get(day(i)) || 0;
  for (let i = 7; i < 14; i++) prior += byDay.get(day(i)) || 0;
  if (!since || since > day(13)) {
    return { tone: "", text: `$${recent.toFixed(2)} in 7 days · too little history to compare` };
  }
  if (prior === 0) {
    return recent === 0
      ? { tone: "", text: "no spend in 14 days" }
      : { tone: "bad", text: `$${recent.toFixed(2)} in 7 days · nothing in the 7 before` };
  }
  const pct = Math.round(((recent - prior) / prior) * 100);
  if (Math.abs(pct) < 5) return { tone: "", text: `flat vs the 7 days before ($${prior.toFixed(2)})` };
  return {
    tone: pct > 0 ? "bad" : "good",
    text: `${pct > 0 ? "up" : "down"} ${fmt(Math.abs(pct))}% vs the 7 days before`
      + ` ($${prior.toFixed(2)} → $${recent.toFixed(2)})`,
  };
}

/** What the Costs tile says.

    THE HEADLINE IS MEASURED MODEL SPEND AND NOTHING ELSE, and the tile says so
    in words. The three provenance tiers — measured (Anthropic tokens), metered
    (Apify's own ledger), entered by hand (Fly / Supabase / Resend / the domain)
    — stay three separate lines and are NEVER added together, here or anywhere
    else on this page, because four of the five fixed costs have never been
    entered. A grand total that quietly treated those four as zero would be a
    fabricated figure sitting in the place a measured one is expected, which is
    the exact failure this panel exists to avoid. */
function opsCostState() {
  const fixedEntered = FIXED_COSTS.filter((c) => c.usd != null);
  const fixedMissing = FIXED_COSTS.length - fixedEntered.length;
  const fixedSum = fixedEntered.reduce((a, c) => a + Number(c.usd), 0);
  // FIXED_COSTS is a constant in this file, not a query, so this line is the
  // one thing the tile can still state truthfully when every read has failed.
  const fixedLine = {
    k: "fixed, monthly", v: "$" + fixedSum.toFixed(2), tier: "entered by hand",
    note: fixedMissing
      ? `only ${fmt(fixedEntered.length)} of ${fmt(FIXED_COSTS.length)} entered —`
        + ` ${fmt(fixedMissing)} unknown, so this is a floor, not the bill`
      : `all ${fmt(FIXED_COSTS.length)} entered`,
  };

  if (OPS_STATE === "loading") {
    return { level: "unknown", head: "Reading…", chips: [], why: "", caveat: "",
             lines: [fixedLine], note: "" };
  }
  if (OPS_STATE === "error" || !OPS) {
    const k = opsErrorKind(OPS_ERR);
    return { level: "unknown", head: "Can't tell", chips: [{ text: "unknown", tone: "bad" }],
             why: "", caveat: k.title + " " + k.fix, lines: [fixedLine], note: "" };
  }

  const opsReadable = Object.keys(OPS.ops).length > 0;
  const apify = OPS.ops["cost.apify"]?.value;
  const apifyLine = apify
    ? { k: "apify, this month", v: "$" + Number(apify.spent_usd).toFixed(2), tier: "metered",
        note: `apify's own meter · of $${apify.breaker_usd} before the breaker` }
    : {
        k: "apify, this month", v: "—", tier: "metered",
        // Two different absences. "Not configured" would be a claim we cannot
        // make when the whole table came back empty.
        note: opsReadable
          ? "meter not configured — no token is set, so nothing reads apify's spend"
          : "not readable — the ops table returned nothing",
      };

  if (!opsReadable) {
    return {
      level: "unknown", head: "Can't tell", chips: [{ text: "unknown", tone: "bad" }], why: "",
      caveat: "No ops data readable. If you expected rows, run supabase/ops_table.sql "
        + "in the Supabase SQL editor, then reload.",
      lines: [{ k: "model, 30 days", v: "—", tier: "measured", note: "not readable" }, apifyLine, fixedLine],
      note: "",
    };
  }

  if (!(OPS.costs || []).length) {
    // Same sentence as the panel below the fold, from the same function.
    const k = opsCostEmptyKind();
    return {
      level: "unknown", head: "Not measured",
      // Neutral, not bad: the read worked and the table is fine. Nothing here
      // is proven broken, and a red chip on a waiting table is the same
      // overstatement in a different colour.
      chips: [{ text: "no cost rows", tone: "" }], why: "",
      caveat: k.title + " " + k.fix,
      lines: [{ k: "model, 30 days", v: "—", tier: "measured", note: "nothing recorded" },
              apifyLine, fixedLine],
      note: "",
    };
  }

  const { usd30, usdFail, passes, unpriced, since, byDay } = opsCostSummary();
  const trend = opsSpendTrend(byDay, since);
  let note = "That headline is model spend only — the three lines above are three"
    + " different kinds of number and are never added up on this page.";
  if (usdFail > 0) note += ` $${usdFail.toFixed(2)} of it went on passes that failed.`;
  if (unpriced > 0) {
    note += ` ${fmt(unpriced)} pass${unpriced === 1 ? "" : "es"} ran on a model with no price`
      + ` on file and ${unpriced === 1 ? "is" : "are"} not counted.`;
  }
  return {
    level: "ready", head: "$" + usd30.toFixed(2), chips: [{ text: trend.text, tone: trend.tone }],
    why: `Measured model spend, 30 days — real token counts at list prices ${PRICES_REV_LABEL},`
      + ` over ${fmt(passes)} recorded pass${passes === 1 ? "" : "es"}. Measuring since ${since}.`,
    caveat: "", lines: [
      { k: "model, 30 days", v: "$" + usd30.toFixed(2), tier: "measured", note: "real token counts" },
      apifyLine, fixedLine,
    ], note,
  };
}

/** Paints both tiles. Called from renderOps() in every branch — never on its
    own, and never on a timer. Head and body are separate hosts because the head
    carries aria-live: it is the sentence worth announcing when a Refresh lands,
    and the alarm list underneath is not. */
function renderOpsHero() {
  const hosts = {
    ih: document.getElementById("ops-issues-head"),
    ib: document.getElementById("ops-issues-body"),
    ch: document.getElementById("ops-costs-head"),
    cb: document.getElementById("ops-costs-body"),
  };
  if (!hosts.ih || !hosts.ib || !hosts.ch || !hosts.cb) return;

  const TONE = { clear: "good", paging: "bad", quiet: "", unknown: "unknown", ready: "" };
  const chips = (list) => (list || [])
    .filter((c) => c && c.text)
    .map((c) => `<span class="chip${c.tone ? " " + c.tone : ""}">${escapeHtml(c.text)}</span>`)
    .join(" ");
  const head = (st) =>
    `<div class="ops-big ${TONE[st.level] || ""}">${escapeHtml(st.head)}</div>`
    + (st.chips?.length ? `<div class="ops-chips">${chips(st.chips)}</div>` : "")
    + (st.why ? `<p class="ops-why">${escapeHtml(st.why)}</p>` : "")
    + (st.caveat ? `<p class="ops-why bad">${escapeHtml(st.caveat)}</p>` : "");

  const iSt = opsIssuesState();
  hosts.ih.innerHTML = head(iSt);
  // Six is not a page size — a dozen rows is the whole table by construction.
  // It is the point past which the tile would push its own costs twin off the
  // first screen, which is the one thing this layout may not do.
  const shown = (iSt.rows || []).slice(0, 6);
  hosts.ib.innerHTML = shown.map((a) => `
    <div class="ops-alarm">
      <span class="chip${a.page ? " bad" : ""}">${a.page ? "pages" : "quiet"}</span>
      <span class="ops-alarm-t">${escapeHtml(a.title || a.key || "")}</span>
      <span class="ops-alarm-b">${escapeHtml(a.body || "")}</span>
    </div>`).join("")
    + ((iSt.rows || []).length > shown.length
      ? `<p class="ops-note">${fmt(iSt.rows.length - shown.length)} more in
           needs attention, below.</p>`
      : "")
    + (iSt.note ? `<p class="ops-note">${escapeHtml(iSt.note)}</p>` : "");

  const cSt = opsCostState();
  hosts.ch.innerHTML = head(cSt);
  hosts.cb.innerHTML = (cSt.lines || []).map((l) => `
    <div class="ops-line">
      <span class="ops-line-k">${escapeHtml(l.k)}</span>
      <span class="ops-line-v">${escapeHtml(l.v)}</span>
      <span class="ops-line-n">${escapeHtml(l.tier)} · ${escapeHtml(l.note)}</span>
    </div>`).join("")
    + (cSt.note ? `<p class="ops-note">${escapeHtml(cSt.note)}</p>` : "");
}


// ---------- Footer ----------
/** Agency-only footer concerns: the live #foot-count and the .foot-link
    [data-tab] wiring to activateTab(). The split-flap wordmark itself is
    shared across all three surfaces and lives in footer.js, self-initialised
    from the DOM rather than called in from here. */
function initFooter(rows) {
  const count = document.getElementById("foot-count");
  if (count) count.textContent = fmt(rows.length);

  document.querySelectorAll(".foot-link[data-tab]").forEach((b) =>
    b.addEventListener("click", () => activateTab(b.dataset.tab)));
}

// ---------- Boot ----------
function renderApp(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    document.querySelector("main").innerHTML = `
      <div class="empty"><p><strong>No data loaded yet.</strong></p>
        <p>Load the database with <code>pipeline/export_supabase.py</code>, then reload.</p></div>`;
    return;
  }
  ALL = rows;
  URL_INDEX = new Map(rows.filter((r) => r.url).map((r) => [canonUrl(r.url), r]));
  renderStats(rows);
  renderSaturation(rows);
  renderBars("by-format", countBy(rows, "format_type"), 8, "f-format");
  renderBars("by-hook", countBy(rows, "hook_pattern"), 8, "f-hook");
  renderBars("by-niche", countBy(rows, "niche_category"), 8, "f-niche");
  renderBars("by-platform", countBy(rows, "platform"), 8, "f-platform");
  renderBars("by-cta", countBy(rows, "cta_type"), 8, "f-cta");
  renderBars("by-visual", countBy(rows, "visual_hook"), 8, "f-visual");
  renderBars("by-length", countBy(rows, "length_bucket"), 8, "f-length");
  // audio_trend holds the platform's sound label, so its tail is hundreds of
  // one-off track names. A sound only earns its own bar at >=1% of the
  // database; the rest roll up so the panel reads as a split, not a playlist.
  const audioPairs = countBy(rows, "audio_trend");
  const audioMin = rows.length * 0.01;
  const majors = audioPairs.filter(([l, n]) => n >= audioMin || l === "(untagged)");
  const tail = audioPairs.filter(([l, n]) => n < audioMin && l !== "(untagged)");
  const tailSum = tail.reduce((a, [, n]) => a + n, 0);
  if (tailSum) majors.push([`(${fmt(tail.length)} named sounds)`, tailSum]);
  renderBars("by-audio", majors.sort((a, b) => b[1] - a[1]), 8, "f-audio");
  const arcPill = document.getElementById("db-arc-pill");
  if (arcPill) arcPill.textContent = fmt(rows.length);

  // CREATOR SOURCES — the default half of the Database tab. Fetched AFTER the
  // scraped corpus and deliberately not awaited: it is a separate table behind
  // its own policy, and a slow or refused read there must not hold up the rest
  // of the app. renderSourcesAll() paints whatever came back, including the
  // "policy probably not applied" empty state.
  initSourcesUi();
  initOpsUi();
  renderSources();                       // paints the loading line immediately
  fetchSources().then(renderSourcesAll);

  initTabs();
  initModal();
  updateSyncBadge();
  renderBriefs();
  // Arrow keys flip through an open brief (unless typing in a field).
  document.addEventListener("keydown", (e) => {
    if (!BRIEF_VIEW || document.getElementById("panel-briefs").hidden) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || "")) return;
    if (document.activeElement?.isContentEditable) return;   // arrows move the caret in a script line
    if (BRIEF_VIEW.expanded == null) return;
    if (e.key === "ArrowLeft" && BRIEF_VIEW.expanded > 0) { BRIEF_VIEW.expanded--; renderBriefs(); }
    if (e.key === "ArrowRight") { BRIEF_VIEW.expanded++; renderBriefs(); }
  });
  initControls();
  initFooter(rows);
  applyFilters();
}

/** A reset or invite link comes back here with the session in the URL
    fragment (Supabase's implicit flow). Take it, strip it from the address bar
    so the tokens never sit in history, and ask for a password. Returns true
    when it took over the gate, so the stored-session path doesn't also run.
    Fragments never reach a server, so this is the only place that can read it.
    Same contract as sessionFromLink() in creator.js; separate bundle, own copy. */
async function sessionFromLink() {
  const hash = location.hash || "";
  if (!hash.includes("access_token") && !hash.includes("error")) return false;
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  history.replaceState(null, "", location.pathname + location.search);
  const err = document.getElementById("err");
  if (p.get("error_description") || p.get("error")) {
    // A stored session may still be good, so fall through to it; if it isn't,
    // this sentence is what stays on the gate.
    err.textContent = "That link has expired or was already used. "
      + "Enter your email and tap Forgot your password for a new one.";
    return false;
  }
  const type = p.get("type");
  const access_token = p.get("access_token"), refresh_token = p.get("refresh_token");
  if (!access_token || !refresh_token) return false;
  try {
    // The fragment carries no user object; the email is what updated_by records.
    const res = await fetch(`${SB_URL}/auth/v1/user`, {
      headers: { apikey: SB_KEY, Authorization: `Bearer ${access_token}` } });
    if (!res.ok) throw new Error(String(res.status));
    const user = await res.json();
    SB_TOKEN = access_token;
    SB_EMAIL = user.email || null;
    SB_UID = user.id || null;
    sbSaveSession({ access_token, refresh_token, user });
  } catch {
    err.textContent = "Couldn't open that link — ask for a fresh one and try again.";
    return true;
  }
  if (type === "recovery" || type === "invite") {
    setResetMode(type === "invite" ? "Choose a password to finish." : "Set a new password to finish.");
    return true;
  }
  return false;   // any other link (a signup confirmation): the stored session takes it from here
}

// Kick off auto-login last, once every Supabase const above is initialized.
// A reset or invite link wins over a stored session.
(async () => { if (!(await sessionFromLink())) resumeSession(); })();
