/* /landing/forward.js: the home page became the marketing page on 2026-12-21 and the web app moved to
   /creator/. Links already out in the world point at "/" and carry the app's state, so this sends them on (to /creator/) WITH the
   query and fragment, the same way /creatorsonly/forward.js does:
   - invites:          /?signup=1&e=<email>&c=<code>
   - confirmations:    /#access_token=…&refresh_token=…
   - password resets:  /#access_token=…&type=recovery
   - expired links:    /#error=…&error_description=…
   - oauth (pkce):     /?code=…
   - app deep links:   /?paste=…, /?lynx=…&brief=…, /?ref=…, /?metric=…
   Only utm_* tags (campaign tracking) stay on the home page. A plain visit stays here.
   Loaded before anything else in <head>, as an external file because the CSP blocks inline scripts. */
(function () {
  var q = new URLSearchParams(location.search), keep = true;
  q.forEach(function (v, k) { if (!/^utm_/i.test(k) && k !== "fbclid" && k !== "gclid") keep = false; });
  if (location.hash.indexOf("=") > -1) keep = false;
  if (!keep) location.replace("/creator/" + location.search + location.hash);
})();
