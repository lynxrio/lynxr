/* /how-it-works/ AND /how-it-works/coach/ ARE RETIRED (owner, 2026-12-09: "remove them"). During the waitlist the
   home page says what lynxr does in one line, and both pages sold a free trial that is not open yet. Links already
   out in the world (search results, old posts, the in-body links inside older answers) land on the home page
   instead of a 404. replace(), so Back does not return to this stub. The query string rides along (utm tags); the
   #fragment pointed at sections that no longer exist, so it is dropped. An external file because the CSP blocks
   inline scripts; the meta refresh in each stub is the no-JS fallback. Both old pages are in git history. */
location.replace("/" + location.search);
