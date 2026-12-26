// Tests for the phone-check Edge Function, run without Deno, Supabase or Apple.
//   node --experimental-strip-types supabase/functions/test_edge_phone_check.mjs
import { generateKeyPairSync, verify } from "node:crypto";
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const ENV = {
  SUPABASE_URL: "https://sb.test", SUPABASE_SERVICE_ROLE_KEY: "service", APPLE_TEAM_ID: "TEAM000000",
  DEVICECHECK_KEY_ID: "KEY0000000", DEVICECHECK_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }),
};
let handler;
globalThis.Deno = { env: { get: (k) => ENV[k] }, serve: (h) => { handler = h; } };
console.error = () => {};

let db, marks, calls, failOn;           // account → state, phone → bit0
const reset = () => { db = {}; marks = {}; calls = []; failOn = null; };
globalThis.fetch = async (url, init = {}) => {
  const u = String(url), body = init.body ? JSON.parse(init.body) : null;
  calls.push(u.split("/").pop());
  if (failOn && failOn(u, body)) { failOn = null; return new Response("down", { status: 500 }); }
  if (u === "https://sb.test/auth/v1/user") {
    const who = init.headers.Authorization.slice(7);
    return who.startsWith("user-") ? Response.json({ id: who }) : new Response("{}", { status: 401 });
  }
  if (u === "https://sb.test/rest/v1/rpc/phone_check") {
    const old = db[body.p_creator];
    if (body.p_state && (!old || old === "pending")) db[body.p_creator] = body.p_state;
    return Response.json(db[body.p_creator] ?? null);
  }
  if (u.startsWith("https://api.devicecheck.apple.com/v1/")) {
    const [h, p, s] = init.headers.Authorization.slice(7).split(".");
    if (!verify("sha256", Buffer.from(h + "." + p), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url")))
      return new Response("bad jwt", { status: 401 });
    if (!body.transaction_id || !(body.timestamp > 1e12)) return new Response("Bad Payload", { status: 400 });
    const phone = body.device_token.slice(0, 6);
    if (phone === "BADBAD") return new Response("Missing or badly formatted device token payload", { status: 400 });
    if (u.endsWith("update_two_bits")) { marks[phone] = body.bit0; return new Response("", { status: 200 }); }
    return phone in marks ? Response.json({ bit0: marks[phone], bit1: false, last_update_time: "2026-12" })
      : new Response("Failed to find bit state", { status: 200 });
  }
  throw new Error("unexpected fetch " + u);
};
await import(new URL("phone-check/index.ts", import.meta.url));

const ask = async (who, body) => {
  const r = await handler(new Request("https://f.test/phone-check", { method: "POST",
    headers: who ? { Authorization: "Bearer " + who } : {}, body: typeof body === "string" ? body : JSON.stringify(body) }));
  const j = await r.json();
  return `${r.status} ${j.state ?? j.error}`;
};
const phone = (n) => ({ token: `PHONE${n}` + "A".repeat(40) });
let failed = 0;
const check = (name, got, want) => { if (got !== want) failed++; console.log(`${got === want ? "ok  " : "FAIL"} ${name}: ${got}`); };

reset();
check("no session", await ask("", phone(1)), "401 not_signed_in");
check("bad session", await ask("nope", phone(1)), "401 not_signed_in");
check("nothing sent yet", await ask("user-a", {}), "200 needed");
check("not a token", await ask("user-a", { token: 7 }), "400 bad_request");
check("not json", await ask("user-a", "{"), "400 bad_request");
check("too big", await ask("user-a", { token: "A".repeat(30_000) }), "400 bad_request");
check("no apple call for any of those", String(calls.includes("query_two_bits")), "false");
check("a new phone", await ask("user-a", phone(1)), "200 fresh");
calls = [];
check("the same account again", await ask("user-a", phone(1)), "200 fresh");
check("and on a second phone", await ask("user-a", phone(2)), "200 fresh");
check("which stays unused", String("PHONE2" in marks) + String(calls.includes("query_two_bits")), "falsefalse");
check("a second account on the first phone", await ask("user-b", phone(1)), "200 used");
check("and it can't move to another phone", await ask("user-b", phone(3)), "200 used");
check("apple refuses the token", await ask("user-c", { token: "BADBAD" + "A".repeat(40) }), "400 bad_token");

reset(); failOn = (u) => u.endsWith("query_two_bits");
check("apple is down", await ask("user-a", phone(1)), "503 try_later");
check("nothing was decided", String(db["user-a"]), "undefined");
check("next try works", await ask("user-a", phone(1)), "200 fresh");
reset(); failOn = (u, b) => u.endsWith("phone_check") && b.p_state === "fresh";
check("marked, then our database failed", await ask("user-a", phone(1)), "503 try_later");
check("the next try isn't punished", await ask("user-a", phone(1)), "200 fresh");
reset(); const k = ENV.DEVICECHECK_KEY_ID; delete ENV.DEVICECHECK_KEY_ID;
check("secrets missing", await ask("user-a", phone(1)), "503 try_later");
ENV.DEVICECHECK_KEY_ID = k;
console.log(failed ? `\n${failed} failed` : "\nall ok");
process.exit(failed ? 1 : 0);
