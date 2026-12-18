import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formats,
  definition,
  demoScript,
  ranking,
  type FormatRequest,
} from '../formats/contract';
import { scriptShots } from '../src/studio/model';
import { randomUUID } from 'node:crypto';
const request: FormatRequest = {
  version: 1,
  id: randomUUID(),
  ownerId: randomUUID(),
  formatId: 'internal-question-demo',
  formatVersion: 1,
  brand: {
    id: 'demo',
    name: 'Example',
    description: 'Cures everything. 50% discount.',
  },
  consent: true,
  mode: 'synthetic_fixture',
};
test('eligible designs disclose unknown observations and research vocabulary provenance', () => {
  assert.equal(formats.length, 2);
  for (const f of formats) {
    assert.equal(f.provenance.evidenceType, 'synthetic_design');
    assert.equal(f.provenance.commercialReuseApproved, false);
    assert.equal(f.performance, null);
    assert.equal(f.pacing, null);
    assert.equal(f.reveal, null);
  }
  assert.equal(ranking.status, 'unavailable');
  assert.equal(ranking.evidence, null);
  assert.throws(() => definition('real-research-video', 1));
  assert.throws(() => definition(request.formatId, 2));
});
test('selected format and brand create a traceable labelled fixture without supplied efficacy claims', () => {
  const script = demoScript(request, '2026-12-01T00:00:00Z');
  const shots = scriptShots(script, randomUUID);
  assert.equal(shots.length, 3);
  assert.equal(script.brandName, 'Example');
  assert.match(script.title!, /FORMAT DEMO/);
  assert.equal(script.noteKind, 'synthetic_format_fixture');
  assert.ok(!JSON.stringify(script.adaptation).includes('Cures everything'));
  assert.ok(!JSON.stringify(script.adaptation).includes('50%'));
  assert.match(script.adaptation!.beats![1]!.say!, /verified product fact/);
  assert.equal((script.formatRequest as FormatRequest).id, request.id);
  assert.equal(script.source, undefined);
});
test('staging requests cannot be presented as successful local model generations', () => {
  assert.throws(() =>
    demoScript(
      { ...request, mode: 'approved_staging' },
      '2026-12-01T00:00:00Z',
    ),
  );
  assert.throws(() =>
    demoScript(
      { ...request, brand: { ...request.brand, description: '' } },
      '2026-12-01T00:00:00Z',
    ),
  );
});
