import assert from 'node:assert/strict';
import test from 'node:test';
import { brandDisplay, scriptDisplay } from '../src/script-display';

test('known examples get a clean display title without losing disclosure or mutating source', () => {
  const record = Object.freeze({ id: '11000000-0000-4000-8000-000000000011', title: 'Synthetic Studio Demo — not AI generation' });
  assert.deepEqual(scriptDisplay(record, record.title), { title: 'Studio walkthrough', example: true });
  assert.equal(record.title, 'Synthetic Studio Demo — not AI generation');
  assert.equal(scriptDisplay({ ...record, title: 'My actual video' }, 'My actual video').example, false);
  assert.equal(brandDisplay({ id: '11000000-0000-4000-8000-000000000012', name: 'Studio Test Brand' }), 'Example brand');
  assert.equal(brandDisplay({ id: 'actual', name: 'Studio Test Brand' }), 'Studio Test Brand');
});

test('real creator titles are preserved even when they contain test or demo', () => {
  assert.deepEqual(scriptDisplay({ id: 'actual', title: 'My product demo' }, 'My product demo'), { title: 'My product demo', example: false });
  assert.equal(scriptDisplay({ id: 'actual', noteKind: 'synthetic_format_fixture' }).example, true);
  assert.deepEqual(scriptDisplay(undefined, 'Needs recovery'), { title: 'Needs recovery', example: false });
});
