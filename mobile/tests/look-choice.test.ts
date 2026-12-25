import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lookChoice } from '../src/look-choice';
test('light and dark are kept, and anything else follows the phone', () => {
  assert.equal(lookChoice('light'), 'light'); assert.equal(lookChoice('dark'), 'dark');
  for (const odd of [undefined, null, '', 'auto', 'Dark', 1]) assert.equal(lookChoice(odd), 'auto');
});
test('the app itself is never locked to one look', () => {
  assert.equal(JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')).expo.userInterfaceStyle, 'automatic');
});
