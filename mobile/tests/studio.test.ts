import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Adaptation } from '../src/contracts';
import {
  editShot,
  interval,
  move,
  newProject,
  scriptShots,
  selected,
  trim,
} from '../src/studio/model';
const job: Adaptation = {
  id: 'original-job',
  status: 'done',
  brandId: 'brand',
  adaptation: {
    hook: 'A supplied hook',
    beats: [
      { say: 'A supplied hook', do: 'Hold camera', show: '', t: '0-3s' },
      { say: 'Explain the idea', show: 'Product', t: '3-7s' },
      { say: 'Try it', t: '7-9s' },
    ],
    cta: 'Try it',
    delivery: 'spoken',
  } as Adaptation['adaptation'],
};
test('shot adapter preserves original fields, ordered timings and repeated hook/CTA provenance', () => {
  const shots = scriptShots(job, randomUUID);
  assert.equal(shots.length, 3);
  assert.deepEqual(
    shots.map((s) => s.targetSeconds),
    [3, 4, 2],
  );
  assert.ok(shots[0]!.sourceRefs.includes('adaptation.hook'));
  assert.ok(shots[2]!.sourceRefs.includes('adaptation.cta'));
  assert.equal(shots[1]!.visual, null);
  assert.equal(shots[0]!.visual, 'Hold camera');
  assert.equal(job.adaptation!.beats!.length, 3);
});
test('silent delivery and unknowns remain explicit; no filming directions are invented from captions', () => {
  const shots = scriptShots(
    {
      id: 'silent',
      status: 'done',
      adaptation: {
        hook: 'Look',
        beats: [{ say: '', show: 'Wait', do: '' }],
        cta: 'Read more',
        delivery: 'silent',
      } as Adaptation['adaptation'],
    },
    randomUUID,
  );
  assert.equal(shots[0]!.spoken, '');
  assert.equal(shots[0]!.onScreen, 'Look');
  assert.equal(shots[1]!.visual, '');
  assert.equal(shots[1]!.targetSeconds, null);
  assert.equal(interval('sometime soon'), null);
  assert.equal(interval('3-1s'), null);
  assert.equal(interval('NaN-4s'), null);
  assert.equal(interval(`${'9'.repeat(400)}-${'9'.repeat(401)}s`), null);
});
test('source segment visuals are attached only by supplied time intervals', () => {
  const shots = scriptShots(
    {
      id: 's',
      status: 'done',
      source: {
        script: {
          segments: [
            [0, 2, 'first'],
            [2, 4, 'second'],
          ],
        },
        shots: [{ t: 2, visual: 'Actual supplied shot note' }],
      },
    },
    randomUUID,
  );
  assert.equal(shots[0]!.visual, null);
  assert.equal(shots[1]!.visual, 'Actual supplied shot note');
  assert.throws(() => scriptShots({ ...job, status: 'running' }, randomUUID));
});
test('project snapshots survive original-script edits and shot edits retain source refs', () => {
  const p = newProject(
    'owner',
    job,
    'Title',
    randomUUID,
    '2026-12-01T00:00:00Z',
  );
  const changed = editShot(p, p.shots[0]!.id, {
    spoken: 'User correction',
    sourceRefs: ['forged'],
  });
  assert.equal(p.shots[0]!.spoken, 'A supplied hook');
  assert.equal(changed.script.snapshot.adaptation!.hook, 'A supplied hook');
  assert.deepEqual(changed.shots[0]!.sourceRefs, p.shots[0]!.sourceRefs);
  assert.equal(p.script.intendedDuration, 9);
  assert.equal(p.script.durationSource, 'adaptation.beats.t');
});
test('trim bounds, selected-take ownership and reorder are checked without deleting takes', () => {
  const p = newProject(
    'owner',
    job,
    'Title',
    randomUUID,
    '2026-12-01T00:00:00Z',
  );
  const shot = p.shots[0]!;
  p.takes.push({
    id: 'take',
    shotId: shot.id,
    file: 'media/take.mov',
    duration: 3,
    width: 1080,
    height: 1920,
    hasAudio: true,
    kind: 'camera',
    state: 'ready',
    createdAt: p.createdAt,
    interrupted: false,
  });
  shot.selectedTakeId = 'take';
  assert.equal(selected(p, shot)?.id, 'take');
  assert.equal(selected(p, p.shots[1]!), undefined);
  for (const [start, end] of [
    [-1, 2],
    [0, 4],
    [1, 1],
    [NaN, 2],
  ])
    assert.throws(() => trim(p, shot.id, start!, end!));
  const cut = trim(p, shot.id, 0.2, 2.5);
  const reordered = move(cut, shot.id, 1);
  assert.equal(reordered.shots[1]!.id, shot.id);
  assert.equal(reordered.takes.length, 1);
  assert.equal(reordered.shots[1]!.trimStart, 0.2);
});
test('long speech stays intact while oversized default manual captions remain disabled',()=>{
 const spoken='Full authored speech '.repeat(40);
 const shots=scriptShots({id:'long-template',status:'done',noteKind:'campaign_template',brandId:'owned',adaptation:{beats:[{say:spoken,do:'Visible demonstration'}]}} as Adaptation,randomUUID);
 assert.equal(shots[0]!.spoken,spoken);assert.equal(shots[0]!.caption,'');assert.equal(shots[0]!.captionEnabled,false);assert.equal(shots[0]!.targetSeconds,null);
});
