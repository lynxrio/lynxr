import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPTION_PRESETS,
  COMBINED_EDITING_PRINCIPLES,
  DEFAULT_CAPTION_PRESET,
  DEFAULT_CREATOR_PREFERENCES,
  PLATFORM_SAFE_AREAS,
  clampCaptionYToSafeArea,
  detectEmphasisWords,
  planBrollPlacements,
  proposeSilenceCuts,
  segmentCaptions,
  staticShotZoomKeyframes,
  validateCreatorPreferences,
  type TimestampedWord,
} from '../src/studio/cutline';

const timed = (words: string[], start = 0, step = 0.28): TimestampedWord[] =>
  words.map((text, i) => ({
    text,
    start: Math.round((start + i * step) * 1000) / 1000,
    end: Math.round((start + i * step + step - 0.04) * 1000) / 1000,
  }));

test('TikTok Default is the initial 3-word caption preset with white text, black outline, transparent bg', () => {
  assert.equal(DEFAULT_CAPTION_PRESET, 'tiktok_default');
  const p = CAPTION_PRESETS.tiktok_default;
  assert.equal(p.maxWords, 3);
  assert.equal(p.font, 'bold');
  assert.equal(p.color, '#FFFFFF');
  assert.equal(p.outline, true);
  assert.equal(p.outlineColor, '#000000');
  assert.equal(p.box, null);
  assert.equal(p.align, 'center');
  assert.equal(p.captionsEnabled, true);
  assert.equal(Object.keys(CAPTION_PRESETS).length, 5);
});

test('3-word segmentation groups natural phrases without stranding dangling modifiers/articles', () => {
  const words = timed(['I', 'actually', 'found', 'three', 'mistakes', 'that', 'most', 'new', 'creators', 'make.']);
  const segments = segmentCaptions(words, { maxWords: 3 });
  assert.deepEqual(
    segments.map(s => s.text),
    ['I actually found', 'three mistakes', 'that most new', 'creators make.'],
  );
  // Every segment starts at its first real spoken word timestamp.
  for (const seg of segments) {
    assert.equal(seg.start, seg.words[0]!.start);
    assert.ok(seg.end >= seg.words[seg.words.length - 1]!.end);
  }
});

test('punctuation is never counted as a word and contractions/multilingual tokens stay intact', () => {
  const words = timed(["Don't", 'skip', '—', 'c’est', 'こんにちは!'], 1.0, 0.3);
  const segments = segmentCaptions(words, { maxWords: 3 });
  assert.equal(segments.every(s => !s.text.includes('—')), true);
  assert.deepEqual(segments.map(s => s.text), ["Don't skip c’est", 'こんにちは!']);
});

test('isolated fillers stay in 1-word captions for reviewed cut proposals', () => {
  const words = timed(['Wait', 'um', 'this', 'works']);
  const segments = segmentCaptions(words, { maxWords: 3 });
  assert.deepEqual(segments.map(s => s.text), ['Wait', 'um', 'this works']);
});

test('silence proposals honor 200ms/500ms/1000ms pacing rules and protect speech & consonant handles', () => {
  const windows = [
    { start: 0.0, end: 0.18, rmsDB: -55 },  // <200ms: preserve
    { start: 1.0, end: 1.9, rmsDB: -55 },   // ~760ms after 70ms handles: trim for educational (>650ms)
    { start: 3.0, end: 4.4, rmsDB: -55 },   // ~1.26s after handles: review (>1000ms)
    { start: 5.0, end: 6.2, rmsDB: -55 },   // overlaps speech cue: never trim
  ];
  const cues = [{ start: 5.1, end: 5.9 }];
  const proposals = proposeSilenceCuts(windows, cues, 'educational', 0, 7);
  assert.equal(proposals.length, 2);
  assert.equal(proposals[0]!.action, 'trim');
  assert.equal(proposals[1]!.action, 'review');
});

test('safe areas clamp captions per platform and shift upward when a face occupies the lower region', () => {
  assert.ok(PLATFORM_SAFE_AREAS.tiktok.bottom >= 0.2);
  assert.equal(clampCaptionYToSafeArea(0.95, 'instagram_reels'), 0.72);
  // Face sitting near y=0.25..0.45 in Vision bottom-origin coords (~0.55..0.75 top-origin)
  assert.equal(clampCaptionYToSafeArea(0.70, 'tiktok', [{ y: 0.25, height: 0.20 }]), 0.22);
});

test('emphasis detection stays restrained and never highlights every word', () => {
  const em = detectEmphasisWords(['I', 'saved', '3', 'hours', 'today']);
  assert.deepEqual(em, [2]);
});

test('creator preferences validate bounds cleanly and default to TikTok Default 3-word captions', () => {
  assert.equal(DEFAULT_CREATOR_PREFERENCES.captionPreset, 'tiktok_default');
  assert.equal(DEFAULT_CREATOR_PREFERENCES.wordsPerCaption, 3);
  const clamped = validateCreatorPreferences({ wordsPerCaption: 99, captionPreset: 'unknown', platform: 'tiktok' });
  assert.equal(clamped.wordsPerCaption, 6);
  assert.equal(clamped.captionPreset, 'tiktok_default');
});

test('Reel 1 (zach.creates.ads): front-loads B-roll in the first half unless clip count covers full length', () => {
  const three = planBrollPlacements(3, 30);
  assert.equal(three.mode, 'front_loaded');
  assert.equal(three.windowEnd, 15);
  assert.equal(three.spacingSeconds, 5);
  assert.deepEqual(three.timestamps, [0, 5, 10]);

  const five = planBrollPlacements(5, 30);
  assert.equal(five.mode, 'front_loaded');
  assert.equal(five.windowEnd, 15);
  assert.equal(five.spacingSeconds, 3);

  const nine = planBrollPlacements(9, 30);
  assert.equal(nine.mode, 'full_length');
  assert.equal(nine.windowEnd, 30);
  assert.equal(nine.timestamps.length, 9);
});

test('Reel 2 (jun_yuh): static-shot zoom keyframes and combined editing defaults', () => {
  assert.deepEqual(staticShotZoomKeyframes('zoom_in', 1.08), { direction: 'zoom_in', startScale: 1, endScale: 1.08 });
  assert.deepEqual(staticShotZoomKeyframes('zoom_out', 1.1), { direction: 'zoom_out', startScale: 1.1, endScale: 1 });
  assert.equal(COMBINED_EDITING_PRINCIPLES.secondPassTrim, true);
  assert.equal(COMBINED_EDITING_PRINCIPLES.frontLoadBrollWhenLimited, true);
  assert.equal(COMBINED_EDITING_PRINCIPLES.captionsAlwaysOnForSoundOff, true);
});

