/* lynxr — set a new password from an emailed link (see reset/index.html). Supabase puts the session in the #fragment:
   #access_token=…&refresh_token=…&type=recovery (or invite / signup / magiclink), or #error=…&error_description=…. */
(function () {
  var SB = "https://esakjfogplfszievvabi.supabase.co", KEY = "sb_publishable_pTFNX2B94PE_DFLL799w4A_4VcH2xTN", MIN = 8;
  var p = new URLSearchParams((location.hash || "").replace(/^#/, ""));
  history.replaceState(null, "", location.pathname); // the tokens never stay in the address bar or history
  var $ = function (id) { return document.getElementById(id); };
  var say = function (t) { $("msg").textContent = t; };
  var done = function (title, text) { $("title").textContent = title; say(text); $("form").hidden = true; $("app").hidden = false; };
  var token = p.get("access_token"), type = p.get("type"), err = p.get("error_description") || p.get("error");
  if (err) return done("that link didn't work", /expired|invalid/i.test(err)
    ? "it has expired or was already used. open the lynxr app and tap forgot password again for a fresh link."
    : err.replace(/\+/g, " "));
  if (!token) return done("open the link from your email", "to set a new password, tap forgot password in the lynxr app and open the link it emails you.");
  if (type !== "recovery" && type !== "invite") return done("you're all set", "your email is confirmed. open the lynxr app and sign in.");
  say(type === "invite" ? "choose a password to finish setting up your account." : "pick a new password for your lynxr account.");
  $("form").hidden = false; $("pw").focus();
  $("form").addEventListener("submit", function (e) {
    e.preventDefault();
    var a = $("pw").value, b = $("pw2").value;
    if (a.length < MIN) return say("use at least 8 characters.");
    if (a !== b) return say("those two don't match. type it again.");
    $("go").disabled = true; say("saving…");
    fetch(SB + "/auth/v1/user", { method: "PUT", headers: { apikey: KEY, Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ password: a }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (x.ok) { $("pw").value = $("pw2").value = ""; return done("password saved", "open the lynxr app and sign in with your new password."); }
        var m = (x.j && (x.j.msg || x.j.message || x.j.error_description)) || "";
        $("go").disabled = false;
        say(/same|different from the old/i.test(m) ? "that's the password you already had. pick a different one."
          : /expired|invalid|jwt/i.test(m) ? "this link has expired. tap forgot password in the app for a fresh one."
          : "couldn't save it. try again, or ask for a fresh link in the app.");
      })
      .catch(function () { $("go").disabled = false; say("couldn't reach lynxr. check your connection and try again."); });
  });
})();
