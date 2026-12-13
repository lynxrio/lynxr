import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const appConfig = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
const reviewNotes = readFileSync(new URL('../launch/APP_STORE_REVIEW_NOTES.md', import.meta.url), 'utf8');

test('App Store review notes defer version and build to the selected candidate', () => {
  assert.match(reviewNotes, /verify against the selected App Store Connect candidate/i);
  assert.doesNotMatch(reviewNotes, /\bbuild(?:\s+number)?\s*[:#]?\s*\d+\b/i);
  assert.doesNotMatch(reviewNotes, /\bversion\s*[:#]?\s*\d+(?:\.\d+)+\b/i);
  assert.equal(reviewNotes.includes(appConfig.expo.version), false);
  assert.equal(reviewNotes.includes(appConfig.expo.ios.buildNumber), false);
});
