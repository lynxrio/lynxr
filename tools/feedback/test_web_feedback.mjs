// Offline tests for Lynxr web feedback shared contract and frontend wiring.
//   node --test tools/feedback/test_web_feedback.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const require = createRequire(import.meta.url);
const F = require(path.join(root, "shared", "feedback.js"));

test("buildFeedbackEnvelope validates consent, category, message, rating, and safe context", () => {
  assert.throws(() => F.buildFeedbackEnvelope({ category: "bug", message: "Broken button", consent: false }), /Confirm/);
  assert.throws(() => F.buildFeedbackEnvelope({ category: "unknown", message: "Hello", consent: true }), /category/);
  assert.throws(() => F.buildFeedbackEnvelope({ category: "bug", message: "   ", consent: true }), /1–2000/);
  assert.throws(() => F.buildFeedbackEnvelope({ category: "bug", message: "x".repeat(2001), consent: true }), /1–2000/);
  assert.throws(() => F.buildFeedbackEnvelope({ category: "rating", message: "Ok", consent: true, rating: 6 }), /1 to 5/);

  const env = F.buildFeedbackEnvelope({
    category: "rating",
    message: "  Hook pacing worked well  ",
    rating: 4,
    consent: true,
    includeContext: true,
    context: {
      stage: "script",
      platform: "web",
      appVersion: "1.0.2",
      generationId: "gen_abc123",
      modelVersion: "eyJ-secret-token", // rejected as token-shaped
      email: "leak@example.com",        // stripped by allowlist
      script: "full private script",    // stripped by allowlist
    },
  });

  assert.deepEqual(env, {
    version: 1,
    category: "rating",
    message: "Hook pacing worked well",
    consent: true,
    rating: 4,
    context: {
      stage: "script",
      platform: "web",
      appVersion: "1.0.2",
      generationId: "gen_abc123",
    },
  });

  const nonRating = F.buildFeedbackEnvelope({
    category: "correction",
    message: "Pronunciation was wrong",
    rating: 5,
    consent: true,
    includeContext: false,
    context: { stage: "edit", platform: "web" },
  });
  assert.equal("rating" in nonRating, false);
  assert.equal("context" in nonRating, false);
});

test("parseFeedbackMessage and normalizeFeedbackRow handle v1 envelopes and legacy plain text", () => {
  const structured = F.normalizeFeedbackRow({
    id: "11111111-1111-1111-1111-111111111111",
    creator_id: "22222222-2222-2222-2222-222222222222",
    email: "  creator@example.com ",
    kind: "idea",
    category: "correction",
    status: "in_progress",
    priority: "high",
    message: JSON.stringify({
      version: 1,
      category: "correction",
      message: "Brand tone drifted too formal",
      consent: true,
      context: { stage: "script", platform: "web" },
    }),
    page: "/#script",
    resolution_note: "Adjusting brand prompt weight",
    action_ref: "PR #42",
    created_at: "2026-12-17T10:00:00Z",
  });

  assert.equal(structured.structured, true);
  assert.equal(structured.category, "correction");
  assert.equal(structured.status, "in_progress");
  assert.equal(structured.priority, "high");
  assert.equal(structured.hasCreator, true);
  assert.equal(structured.email, "creator@example.com");
  assert.equal(structured.context.stage, "script");
  assert.equal(structured.actionRef, "PR #42");

  const legacyBroken = F.normalizeFeedbackRow({
    id: "33333333-3333-3333-3333-333333333333",
    creator_id: null,
    email: "",
    kind: "broken",
    message: "Export button stuck on Safari",
    page: "/creator",
    created_at: "2026-08-15T10:00:00Z",
  });
  assert.equal(legacyBroken.structured, false);
  assert.equal(legacyBroken.category, "bug");
  assert.equal(legacyBroken.status, "new");
  assert.equal(legacyBroken.priority, "normal");
  assert.equal(legacyBroken.hasCreator, false);
});

test("redactFeedbackForExport strips PII and deduplicates IDs", () => {
  const rowA = {
    id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    creator_id: "user-secret-id",
    has_creator: true,
    email: "private@example.com",
    kind: "broken",
    category: "bug",
    status: "triaged",
    priority: "urgent",
    message: JSON.stringify({
      version: 1,
      category: "bug",
      message: "Audio muted after retake",
      consent: true,
      context: { stage: "record", platform: "ios", build: "20" },
    }),
    page: "/studio",
    action_ref: "LYN-88",
    resolution_note: "Reproduced on iOS 18",
    resolved_by: "staff-uuid",
    resolved_at: null,
    created_at: "2026-12-17T11:00:00Z",
  };
  const exported = F.redactFeedbackForExport([rowA, { ...rowA }]);
  assert.equal(exported.length, 1);
  const item = exported[0];
  assert.equal("email" in item, false);
  assert.equal("creator_id" in item, false);
  assert.equal("hasCreator" in item, false);
  assert.equal("resolvedBy" in item, false);
  assert.equal("resolved_by" in item, false);
  assert.equal(item.stage, "record");
  assert.equal(item.platform, "ios");
  assert.equal(item.build, "20");
  assert.equal(item.actionRef, "LYN-88");
  assert.equal(item.message, "Audio muted after retake");
});

test("index.html and creator.js remove third-party Sheet mirroring and enforce consent/redaction", () => {
  const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const creatorJs = fs.readFileSync(path.join(root, "creator.js"), "utf8");

  const cspHosts = (indexHtml.match(/https:\/\/[^\s;"']+/g) || []).map((raw) => {
    try { return new URL(raw).hostname.toLowerCase(); } catch { return ""; }
  });
  for (const blocked of ["script.google.com", "script.googleusercontent.com"]) {
    assert.equal(
      cspHosts.some((h) => h === blocked || h.endsWith(`.${blocked}`)),
      false,
      `CSP must not allow ${blocked}`,
    );
  }


  assert.equal(creatorJs.includes("FEEDBACK_SHEET_URL"), false, "Third-party sheet URL must be removed");
  assert.equal(creatorJs.includes("mirrorToSheet"), false, "Third-party sheet mirror helper must be removed");
  assert.match(creatorJs, /id="fb-consent"/);


  assert.match(creatorJs, /LynxrProduct.feedbackEnvelope/);
  assert.match(creatorJs, /SB_UID !== owner/);
  assert.equal(/id="fb-email"[^>]*value="\$\{escapeHtml\(SB_EMAIL\)\}"/.test(creatorJs), false, "Email must not be prefilled silently");
});

test("agencyonly/index.html, app.js, and app.css wire staff feedback triage safely", () => {
  const agencyHtml = fs.readFileSync(path.join(root, "agencyonly", "index.html"), "utf8");
  const appJs = fs.readFileSync(path.join(root, "app.js"), "utf8");
  const appCss = fs.readFileSync(path.join(root, "feedback-admin.css"), "utf8");

  assert.match(agencyHtml, /id="tab-feedback"/);
  assert.match(agencyHtml, /id="panel-feedback"/);
  assert.match(agencyHtml, /data-tab="tab-feedback"/);
  assert.match(agencyHtml, /<script src="\/shared\/feedback\.js\?v=[^"]+" defer><\/script>/);

  assert.match(appJs, /cmStripAgencyChrome[\s\S]*"tab-feedback"[\s\S]*"panel-feedback"/);
  assert.match(appJs, /\["tab-feedback",\s*"panel-feedback"\]/);
  assert.match(appJs, /tabId === "tab-feedback"[\s\S]*fbLoad\(\)/);
  assert.match(appJs, /\/rest\/v1\/rpc\/staff_feedback_list/);
  assert.match(appJs, /\/rest\/v1\/rpc\/staff_update_feedback/);
  assert.match(appJs, /\/rest\/v1\/rpc\/staff_purge_detached_feedback/);
  assert.match(appJs, /redactFeedbackForExport/);
  assert.match(appJs, /armDelete\(purgeBtn,/);
  assert.match(appJs, /\$\{escapeHtml\(row\.message\)\}/);
  assert.match(appJs, /\$\{escapeHtml\(row\.email\)\}/);

  assert.match(appCss, /body\.agency #panel-feedback \.fb-card/);
  assert.match(appCss, /\.fb-consent-stack/);
});

test('staff feedback arriving after an account change is discarded before rendering', async () => {
  const {default:vm}=await import('node:vm');
  const source=fs.readFileSync(path.join(root,'app.js'),'utf8');
  const logic=source.slice(source.indexOf('function fbOwnerCurrent('),source.indexOf('function fbExportRedacted('));
  let complete;let renders=0;let clears=0;
  const context={SB_UID:'staff-a',SB_TOKEN:'synthetic',sbLoadSession:()=>({user:{id:context.SB_UID}}),
    FB_STATE:{rows:[],owner:null,loading:false},document:{getElementById:()=>({replaceChildren:()=>clears++})},
    fbShared:()=>({normalizeFeedbackRow:r=>r}),renderFeedbackAdmin:()=>renders++,CM_MODE:false,
    sbFetch:()=>new Promise(resolve=>{complete=resolve;}),cbError:()=>''};
  vm.createContext(context);vm.runInContext(logic,context);
  const pending=vm.runInContext('fbLoad()',context);
  context.SB_UID='staff-b';complete([{id:'private-staff-a-response'}]);await pending;
  assert.equal(context.FB_STATE.rows.length,0);assert.equal(renders,1);assert.equal(clears,1);
});
