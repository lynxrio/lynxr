/* lynxr.io/ is the marketing page, but the iPhone app's "forgot password" emails (and any old confirm or invite email) still
   come back to https://lynxr.io/ with the session in the #fragment. Only those go on to /reset/, which sets the new
   password. Everything else stays here. Runs first in <head>, before anything paints. */
(function () {
  var h = location.hash || "";
  if (/(^#|&)(access_token|error|error_code)=/.test(h)) location.replace("/reset/" + h);
})();
