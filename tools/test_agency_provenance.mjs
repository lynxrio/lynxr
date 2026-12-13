// Exercise the real campaign snapshot and creator-copy functions without
// loading either browser app's DOM-bound startup code.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function extractFunction(file, name) {
  const source = fs.readFileSync(path.join(root, file), "utf8");
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `could not find ${name} in ${file}`);
  const end = source.indexOf("\n}\n", start);
  assert.notEqual(end, -1, `could not find the end of ${name} in ${file}`);
  return source.slice(start, end + 2);
}

const sendDoc = vm.runInNewContext(
  `${extractFunction("app.js", "agencySendDoc")}\nagencySendDoc`,
  {
    cbView: (format) => ({ title: format.title, beats: format.beats }),
    cbIsScratch: () => false,
    cbNeedsAll: () => [],
    cbBeatsWithNotes: (format, mapBeat) => format.beats.map(mapBeat),
  },
);

const campaignId = "campaign-123";
const doc = sendDoc(
  { id: campaignId, name: "Spring launch", instructions: "", brand_context: {} },
  [{
    id: "format-456",
    status: "done",
    title: "Opening hook",
    source_url: "https://www.tiktok.com/@maker/video/123",
    beats: [],
  }],
  { company: "Acme" },
);

assert.equal(doc.campaign_id, campaignId, "sent campaign snapshot retains its source campaign ID");

const creatorContext = {
  ME: { adaptations: [], trash: [], brands: [] },
  ensureLibraryItem: () => ({ item: { id: "library-789" } }),
  newId: (() => { let n = 0; return () => `new-${++n}`; })(),
  trackCode: () => "ACME",
  lynxClipOf: () => null,
  lynxCoverOf: () => null,
  save: () => {},
  renderSide: () => {},
  renderPane: () => {},
};
const addFormat = vm.runInNewContext(
  `${extractFunction("creator.js", "addAgencyFormat")}\naddAgencyFormat`,
  creatorContext,
);

const result = addFormat(doc, doc.formats[0], "brief-321");
assert.equal(result.ok, true, "creator can copy the delivered format");
assert.equal(creatorContext.ME.adaptations[0].fromAgency.briefId, "brief-321");
assert.equal(creatorContext.ME.adaptations[0].fromAgency.campaignId, campaignId,
  "creator's copy retains the source campaign ID");
assert.equal(creatorContext.ME.adaptations[0].fromAgency.formatId, "format-456");

console.log("campaign ID survives campaign snapshot and creator copy");
