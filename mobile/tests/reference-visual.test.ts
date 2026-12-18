import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { scriptSections, type Adaptation } from '../src/contracts';
import { scriptShots } from '../src/studio/model';
import { libraryReader } from '../src/library-read';
import { canRecordScript, originalScript } from '../../shared/product';

test('build-21 source reader and Studio accept visual references without promoting OCR into speech', async () => {
  const job: Adaptation = JSON.parse(JSON.stringify({
    id: 'visual-reference', status: 'done', source: {
      duration: 4, script: { has_speech: false, text: '', segments: [],
        reference_analysis: { version: 1, audio_status: 'no_audio' } },
      shots: [{ t: 2, visual: '[2s] AI visual description (sampled): Box moves to the right',
        visual_description: 'Box moves to the right', onscreen_text: 'PAYOFF',
        evidence: { visual: 'ai_generated_description', onscreen_text: 'vision_ocr' } }],
    },
  }));
  const read = libraryReader(async () => ({ adaptations: [job] }), async () => { throw new Error('Optional RPC unavailable'); });
  const data = await read();
  assert.deepEqual(data.adaptations![0], job, 'Additive analysis metadata survives the existing reader');
  const sections = scriptSections(job);
  assert.deepEqual(sections.map(s => s.title), ['What’s on screen']);
  assert.ok(sections[0]!.lines.includes('Text: PAYOFF'));
  assert.match(sections[0]!.lines[0]!, /\[2s\] AI visual description/);
  const source = originalScript(job);
  assert.ok(canRecordScript(source));
  const shots = scriptShots(source!, randomUUID);
  assert.equal(shots[0]!.spoken, null);
  assert.equal(shots[0]!.onScreen, 'PAYOFF');
  assert.match(shots[0]!.visual!, /AI visual description/);
  assert.deepEqual(job.source!.script!.segments, []);
});

test('mixed source keeps spoken transcription and OCR in separate existing sections', () => {
  const job: Adaptation = { id: 'mixed', status: 'done', source: {
    script: { text: 'Look here', segments: [[0, 2, 'Look here']] },
    shots: [{ t: 0.5, visual: '[0.5s] AI visual description (sampled): Box on desk', onscreen_text: 'Different words' }],
  } };
  const sections = scriptSections(job);
  assert.deepEqual(sections[0], { title: 'What they say', lines: ['Look here'] });
  assert.ok(sections[1]!.lines.includes('Text: Different words'));
  const shots = scriptShots(job, randomUUID);
  assert.equal(shots[0]!.spoken, 'Look here');
  assert.equal(shots[0]!.onScreen, 'Different words');
});
