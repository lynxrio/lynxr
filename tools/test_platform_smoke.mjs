#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

// 1. Verify key HTML routes exist and carry expected accessibility/CSP invariants
for (const rel of [
  "index.html",
  "pricing/index.html",
  "agencyonly/index.html",
  "creatorsonly/index.html",
  "join/index.html",
]) {
  const full = path.join(ROOT, rel);
  assert.ok(fs.existsSync(full), `Missing route file: ${rel}`);
}

const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
assert.match(
  indexHtml,
  /<h1[^>]+id="lp-one-h"[^>]+aria-label="[^"]+"/,
  "Home <h1> must expose a non-empty aria-label for screen readers",
);

// 2. Verify P0/P1 functional fixes in creator.js
const creatorJs = fs.readFileSync(path.join(ROOT, "creator.js"), "utf8");
assert.match(
  creatorJs,
  /if \(room <= 0\) \{\s*fieldError\(input, "composer-note", quotaWallText\(\)\);/,
  "Quota-full composer submit must render inline fieldError feedback",
);
assert.match(
  creatorJs,
  /const effectiveStatus = body\.includes\("bp-fail"\) \? "failed" : a\.status;/,
  "Failed script cards must not render ready statusClass",
);

await import("./platform_qa/test_controls.mjs");

console.log("ALL PLATFORM SMOKE CHECKS OK");
