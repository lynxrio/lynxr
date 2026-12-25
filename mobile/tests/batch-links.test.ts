import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractBatchVideoUrls, MAX_BATCH_LINKS } from '../src/batch-links';

test('extracts, canonicalizes, deduplicates, and counts invalid/truncated batch links', () => {
  const input = [
    'https://www.tiktok.com/@creator/video/7400000000000000001?is_from_webapp=1',
    'https://tiktok.com/@creator/video/7400000000000000001',
    'https://www.instagram.com/reel/CDUMkliABpa/?igsh=abc',
    'https://instagram.com/p/CDUMkliABpa/',
    'not-a-link',
    'https://evil.example/reel/CDUMkliABpa/',
  ].join('\n');

  const res = extractBatchVideoUrls(input);
  assert.equal(res.urls.length, 2);
  assert.equal(res.skippedDuplicates, 2);
  assert.equal(res.invalid, 2);
  assert.equal(res.truncated, false);
});

test('caps batch parsing at MAX_BATCH_LINKS', () => {
  const input = Array.from(
    { length: MAX_BATCH_LINKS + 5 },
    (_, i) => `https://www.tiktok.com/@creator/video/${String(7400000000000000000n + BigInt(i))}`
  ).join(' ');
  const res = extractBatchVideoUrls(input);
  assert.equal(res.urls.length, MAX_BATCH_LINKS);
  assert.equal(res.truncated, true);
  assert.equal(res.invalid, 0);
});
