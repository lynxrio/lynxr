/**
 * Operation Cutline — Lynxr Intelligent Short-Form Editing Engine.
 *
 * Core principles:
 * - Default to 3 words per caption (`tiktok_default`), bold white sans-serif, black outline, transparent background.
 * - Phrase-aware segmentation using REAL word-level timestamps (never interpolates whole sentences, never invents speech).
 * - Reversible, audio-safe silence & pacing heuristics preserving natural pauses and consonant handles.
 * - Configurable 9:16 platform safe areas for TikTok, Instagram Reels, YouTube Shorts, and Facebook Reels.
 * - Restrained emphasis detection (never highlights every word).
 * - Explicit creator preference persistence (never claims automatic learning without real feedback loops).
 */

import type { Font } from './timeline';

export type CaptionPresetId = 'tiktok_default' | 'minimal' | 'dynamic' | 'podcast' | 'brand';
export type TargetPlatform = 'tiktok' | 'instagram_reels' | 'youtube_shorts' | 'facebook_reels';
export type PacingProfileId = 'educational' | 'storytelling' | 'entertainment' | 'product_review' | 'brand_promotion';
export type CaptionAnimation = 'none' | 'fade' | 'pop' | 'slide';

export type TimestampedWord = {
  text: string;
  start: number; // seconds, UTC-agnostic clip-relative
  end: number;   // seconds
};

export type CutlineCaptionSegment = {
  text: string;
  start: number;
  end: number;
  words: TimestampedWord[];
  emphasisIndices: number[];
};

export type CaptionPreset = {
  id: CaptionPresetId;
  label: string;
  maxWords: number; // 1..6, default 3 for tiktok_default
  preferredWords: [number, number];
  font: Font;
  fontSize: number; // px on 1080x1920 canvas
  color: string;
  outline: boolean;
  outlineColor: string;
  outlineThickness: number;
  box: string | null; // null = transparent
  align: 'left' | 'center' | 'right';
  y: number; // normalized 0..1 vertical center (lower-middle safe area = 0.72)
  uppercase: boolean;
  highlightActiveWord: boolean;
  highlightColor: string;
  animation: CaptionAnimation;
  captionsEnabled: boolean;
};

export const CAPTION_PRESETS: Record<CaptionPresetId, CaptionPreset> = {
  tiktok_default: {
    id: 'tiktok_default',
    label: 'TikTok Default',
    maxWords: 3,
    preferredWords: [2, 3],
    font: 'bold',
    fontSize: 78,
    color: '#FFFFFF',
    outline: true,
    outlineColor: '#000000',
    outlineThickness: 10,
    box: null,
    align: 'center',
    y: 0.72,
    uppercase: false,
    highlightActiveWord: false,
    highlightColor: '#FFD83B',
    animation: 'fade',
    captionsEnabled: true,
  },
  minimal: {
    id: 'minimal',
    label: 'Minimal',
    maxWords: 4,
    preferredWords: [2, 4],
    font: 'classic',
    fontSize: 64,
    color: '#FFFFFF',
    outline: true,
    outlineColor: '#141412',
    outlineThickness: 6,
    box: null,
    align: 'center',
    y: 0.76,
    uppercase: false,
    highlightActiveWord: false,
    highlightColor: '#FFFFFF',
    animation: 'none',
    captionsEnabled: true,
  },
  dynamic: {
    id: 'dynamic',
    label: 'Dynamic',
    maxWords: 3,
    preferredWords: [2, 3],
    font: 'loud',
    fontSize: 82,
    color: '#FFFFFF',
    outline: true,
    outlineColor: '#000000',
    outlineThickness: 11,
    box: null,
    align: 'center',
    y: 0.71,
    uppercase: true,
    highlightActiveWord: true,
    highlightColor: '#F0569B',
    animation: 'pop',
    captionsEnabled: true,
  },
  podcast: {
    id: 'podcast',
    label: 'Podcast',
    maxWords: 5,
    preferredWords: [3, 5],
    font: 'classic',
    fontSize: 60,
    color: '#FAF7F2',
    outline: false,
    outlineColor: '#000000',
    outlineThickness: 0,
    box: '#141412',
    align: 'center',
    y: 0.74,
    uppercase: false,
    highlightActiveWord: false,
    highlightColor: '#FFD83B',
    animation: 'none',
    captionsEnabled: true,
  },
  brand: {
    id: 'brand',
    label: 'Brand',
    maxWords: 3,
    preferredWords: [2, 3],
    font: 'bold',
    fontSize: 74,
    color: '#FFFFFF',
    outline: true,
    outlineColor: '#141412',
    outlineThickness: 8,
    box: null,
    align: 'center',
    y: 0.72,
    uppercase: false,
    highlightActiveWord: true,
    highlightColor: '#F0569B',
    animation: 'fade',
    captionsEnabled: true,
  },
};

export const DEFAULT_CAPTION_PRESET: CaptionPresetId = 'tiktok_default';

export type SafeArea = {
  platform: TargetPlatform;
  label: string;
  top: number;      // normalized fraction from top to avoid
  bottom: number;   // normalized fraction from bottom to avoid
  left: number;     // normalized fraction from left to avoid
  right: number;    // normalized fraction from right to avoid (action rail)
  captionY: number; // recommended normalized vertical center
};

export const PLATFORM_SAFE_AREAS: Record<TargetPlatform, SafeArea> = {
  tiktok: {
    platform: 'tiktok',
    label: 'TikTok',
    top: 0.11,
    bottom: 0.22,
    left: 0.06,
    right: 0.16,
    captionY: 0.72,
  },
  instagram_reels: {
    platform: 'instagram_reels',
    label: 'Instagram Reels',
    top: 0.10,
    bottom: 0.24,
    left: 0.06,
    right: 0.16,
    captionY: 0.70,
  },
  youtube_shorts: {
    platform: 'youtube_shorts',
    label: 'YouTube Shorts',
    top: 0.09,
    bottom: 0.21,
    left: 0.06,
    right: 0.15,
    captionY: 0.73,
  },
  facebook_reels: {
    platform: 'facebook_reels',
    label: 'Facebook Reels',
    top: 0.10,
    bottom: 0.22,
    left: 0.06,
    right: 0.15,
    captionY: 0.72,
  },
};

export function clampCaptionYToSafeArea(
  desiredY: number,
  platform: TargetPlatform,
  faceBounds?: { y: number; height: number }[],
): number {
  const area = PLATFORM_SAFE_AREAS[platform];
  const minY = area.top + 0.06;
  const maxY = 1 - area.bottom - 0.04;
  let y = Math.min(maxY, Math.max(minY, desiredY));
  if (faceBounds && faceBounds.length > 0) {
    // Vision bounding boxes are bottom-origin; convert face center to top-origin normalized Y.
    const faceCoversLower = faceBounds.some(f => {
      const topOriginY = 1 - (f.y + f.height);
      const topOriginBottom = 1 - f.y;
      return y >= topOriginY - 0.04 && y <= topOriginBottom + 0.04;
    });
    if (faceCoversLower) {
      y = Math.min(maxY, Math.max(minY, 0.22));
    }
  }
  return Math.round(y * 1000) / 1000;
}

export type PacingProfile = {
  id: PacingProfileId;
  label: string;
  preserveUnderMs: number;
  evaluateMs: number;
  trimOverMs: number;
  reviewOverMs: number;
  audioHandleMs: number;
  preferStraightCuts: boolean;
};

export const PACING_PROFILES: Record<PacingProfileId, PacingProfile> = {
  educational: { id: 'educational', label: 'Educational', preserveUnderMs: 200, evaluateMs: 500, trimOverMs: 650, reviewOverMs: 1000, audioHandleMs: 70, preferStraightCuts: true },
  storytelling: { id: 'storytelling', label: 'Storytelling', preserveUnderMs: 250, evaluateMs: 600, trimOverMs: 900, reviewOverMs: 1200, audioHandleMs: 80, preferStraightCuts: true },
  entertainment: { id: 'entertainment', label: 'Entertainment', preserveUnderMs: 150, evaluateMs: 350, trimOverMs: 450, reviewOverMs: 850, audioHandleMs: 50, preferStraightCuts: true },
  product_review: { id: 'product_review', label: 'Product review', preserveUnderMs: 200, evaluateMs: 500, trimOverMs: 600, reviewOverMs: 1000, audioHandleMs: 65, preferStraightCuts: true },
  brand_promotion: { id: 'brand_promotion', label: 'Brand promo', preserveUnderMs: 200, evaluateMs: 500, trimOverMs: 600, reviewOverMs: 1000, audioHandleMs: 70, preferStraightCuts: true },
};

const DANGLING_WORDS = new Set([
  'a', 'an', 'the', 'of', 'to', 'in', 'for', 'with', 'on', 'at', 'from', 'by',
  'my', 'your', 'our', 'his', 'her', 'their', 'its', 'this', 'that', 'these', 'those',
  'most', 'very', 'and', 'or', 'but', 'not', 'so', 'as',
]);

const FILLER_RE = /^(um+|uh+|er+m?|ah+|hm+)[.,!?]?$/i;
const SENTENCE_END_RE = /[.!?]$/;
const CTA_WORDS = new Set(['save', 'follow', 'comment', 'share', 'link', 'bio', 'try', 'grab', 'tap', 'subscribe']);
const CONTRAST_WORDS = new Set(['actually', 'never', 'always', 'stop', 'instead', 'wrong', 'secret', 'mistake', 'mistakes', 'first', 'free']);

function normalizeToken(text: string): string {
  return text.trim().replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '').toLowerCase();
}

function isCountableWord(text: string): boolean {
  return normalizeToken(text).length > 0;
}

/**
 * Restrained emphasis detection (numbers, CTAs, contrasts, and script-defined emphasis tokens).
 * Never highlights every word in a caption.
 */
export function detectEmphasisWords(words: string[], scriptEmphasis: string[] = []): number[] {
  const custom = new Set(scriptEmphasis.map(normalizeToken).filter(Boolean));
  const out: number[] = [];
  for (let i = 0; i < words.length; i++) {
    const clean = normalizeToken(words[i]!);
    if (!clean) continue;
    const isNumber = /\d/.test(clean);
    if (custom.has(clean) || isNumber || CTA_WORDS.has(clean) || CONTRAST_WORDS.has(clean)) {
      out.push(i);
      if (out.length >= Math.max(1, Math.floor(words.length / 2))) break;
    }
  }
  return out;
}

export type SegmentOptions = {
  maxWords?: number; // 1..6, default 3
  maxGapSeconds?: number;
  maxDurationSeconds?: number;
  minSegmentSeconds?: number;
  scriptEmphasis?: string[];
  enableEmphasis?: boolean;
};

/**
 * Phrase-aware, word-timestamp-synchronized caption segmentation.
 * - Defaults to max 3 words per caption (TikTok Default).
 * - Never splits a word and never invents timestamps for unrecorded speech.
 * - Punctuation is never counted as a word.
 * - Avoids stranding articles, prepositions, or modifiers at the end of a group when splitting earlier improves readability.
 */
export function segmentCaptions(
  rawWords: TimestampedWord[],
  options: SegmentOptions = {},
): CutlineCaptionSegment[] {
  const maxWords = Math.min(6, Math.max(1, Math.round(options.maxWords ?? 3)));
  const maxGap = options.maxGapSeconds ?? 0.45;
  const maxDuration = options.maxDurationSeconds ?? 2.2;
  const minDuration = options.minSegmentSeconds ?? 0.18;

  const words = rawWords
    .map(w => ({ ...w, text: w.text.trim() }))
    .filter(w => Number.isFinite(w.start) && Number.isFinite(w.end) && w.end > w.start && w.text.length > 0 && isCountableWord(w.text))
    .sort((a, b) => a.start - b.start);

  const groups: TimestampedWord[][] = [];
  for (const word of words) {
    const current = groups[groups.length - 1];
    if (!current) {
      groups.push([word]);
      continue;
    }
    const prev = current[current.length - 1]!;
    const gap = word.start - prev.end;
    const span = word.end - current[0]!.start;
    const prevEndedSentence = SENTENCE_END_RE.test(prev.text);
    const isolateFiller = FILLER_RE.test(word.text) || FILLER_RE.test(prev.text);

    if (isolateFiller || prevEndedSentence || gap >= maxGap || span > maxDuration || current.length >= maxWords) {
      // If we hit maxWords and the last word in `current` is a dangling modifier/article/preposition,
      // shift it into the next group so phrases read naturally (e.g., "I actually found" / "three mistakes" / "that most new" / "creators make.").
      if (!isolateFiller && !prevEndedSentence && current.length >= 2 && maxWords >= 3) {
        const lastNorm = normalizeToken(prev.text);
        if (DANGLING_WORDS.has(lastNorm)) {
          const moved = current.pop()!;
          groups.push([moved, word]);
          continue;
        }
      }
      groups.push([word]);
    } else {
      current.push(word);
    }
  }

  return groups.map(group => {
    const first = group[0]!;
    const last = group[group.length - 1]!;
    const text = group.map(w => w.text).join(' ');
    const start = Math.round(first.start * 1000) / 1000;
    const end = Math.round(Math.max(last.end, start + minDuration) * 1000) / 1000;
    return {
      text,
      start,
      end,
      words: group,
      emphasisIndices: options.enableEmphasis ? detectEmphasisWords(group.map(w => w.text), options.scriptEmphasis) : [],
    };
  });
}

export type SilenceProposal = {
  start: number;
  end: number;
  durationMs: number;
  action: 'trim' | 'review';
  reason: string;
};

/**
 * Audio-aware dead-air proposals preserving natural breathing and consonant handles.
 * Returns reversible proposals; never mutates source media.
 */
export function proposeSilenceCuts(
  windows: { start: number; end: number; rmsDB: number }[],
  cues: { start: number; end: number }[],
  profileId: PacingProfileId,
  clipStart: number,
  clipEnd: number,
  silenceDB = -42,
): SilenceProposal[] {
  const profile = PACING_PROFILES[profileId];
  const handle = profile.audioHandleMs / 1000;
  const quiet: [number, number][] = [];

  for (const w of windows) {
    if (w.rmsDB > silenceDB || w.end <= clipStart || w.start >= clipEnd) continue;
    const a = Math.max(clipStart, w.start);
    const b = Math.min(clipEnd, w.end);
    const last = quiet[quiet.length - 1];
    if (last && a - last[1] < 0.025) last[1] = b;
    else quiet.push([a, b]);
  }

  const proposals: SilenceProposal[] = [];
  for (const [a, b] of quiet) {
    const left = Math.round((a + handle) * 1000) / 1000;
    const right = Math.round((b - handle) * 1000) / 1000;
    const durationMs = Math.round((right - left) * 1000);
    if (durationMs < profile.preserveUnderMs) continue;
    if (cues.some(c => c.start < right + 0.08 && c.end > left - 0.08)) continue;
    if (durationMs >= profile.reviewOverMs) {
      proposals.push({
        start: left,
        end: right,
        durationMs,
        action: 'review',
        reason: `Long pause (${(durationMs / 1000).toFixed(2)}s) — review before trimming in case it is intentional.`,
      });
    } else if (durationMs >= profile.trimOverMs) {
      proposals.push({
        start: left,
        end: right,
        durationMs,
        action: 'trim',
        reason: `Dead air (${(durationMs / 1000).toFixed(2)}s) above ${profile.label} threshold (${profile.trimOverMs}ms).`,
      });
    }
  }
  return proposals;
}

export type CreatorEditingPreferences = {
  version: 1;
  captionPreset: CaptionPresetId;
  wordsPerCaption: number; // 1..6
  platform: TargetPlatform;
  captionY: number;
  pacing: PacingProfileId;
  trimSilence: boolean;
  autoZoom: boolean;
  voiceEnhance: boolean;
  transitions: boolean;
};

export const DEFAULT_CREATOR_PREFERENCES: CreatorEditingPreferences = {
  version: 1,
  captionPreset: 'tiktok_default',
  wordsPerCaption: 3,
  platform: 'tiktok',
  captionY: 0.72,
  pacing: 'educational',
  trimSilence: true,
  autoZoom: false,
  voiceEnhance: true,
  transitions: false,
};

export function validateCreatorPreferences(raw: unknown): CreatorEditingPreferences {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_CREATOR_PREFERENCES };
  const r = raw as Record<string, unknown>;
  const preset = (typeof r.captionPreset === 'string' && r.captionPreset in CAPTION_PRESETS
    ? r.captionPreset
    : 'tiktok_default') as CaptionPresetId;
  const platform = (typeof r.platform === 'string' && r.platform in PLATFORM_SAFE_AREAS
    ? r.platform
    : 'tiktok') as TargetPlatform;
  const pacing = (typeof r.pacing === 'string' && r.pacing in PACING_PROFILES
    ? r.pacing
    : 'educational') as PacingProfileId;
  const wordsPerCaption = typeof r.wordsPerCaption === 'number' && Number.isFinite(r.wordsPerCaption)
    ? Math.min(6, Math.max(1, Math.round(r.wordsPerCaption)))
    : 3;
  const captionY = typeof r.captionY === 'number' && Number.isFinite(r.captionY)
    ? clampCaptionYToSafeArea(r.captionY, platform)
    : PLATFORM_SAFE_AREAS[platform].captionY;
  return {
    version: 1,
    captionPreset: preset,
    wordsPerCaption,
    platform,
    captionY,
    pacing,
    trimSilence: typeof r.trimSilence === 'boolean' ? r.trimSilence : true,
    autoZoom: typeof r.autoZoom === 'boolean' ? r.autoZoom : false,
    voiceEnhance: typeof r.voiceEnhance === 'boolean' ? r.voiceEnhance : true,
    transitions: typeof r.transitions === 'boolean' ? r.transitions : false,
  };
}

/**
 * Reel 1 (zach.creates.ads): "Win the first half."
 * - 3 B-rolls in a 30s ad -> front-load 0:00–0:15 (~5s spacing)
 * - 4–6 B-rolls in a 30s ad -> front-load 0:00–0:15 (~2.5–4s spacing)
 * - 8–10 B-rolls in a 30s ad -> full length 0:00–0:30 (~3–4s spacing)
 * Full-length coverage is used only when there are enough clips (scaled proportionally to duration).
 */
export type BrollPlacementPlan = {
  windowStart: number;
  windowEnd: number;
  spacingSeconds: number;
  mode: 'front_loaded' | 'full_length';
  timestamps: number[];
};

export function planBrollPlacements(clipCount: number, durationSeconds: number): BrollPlacementPlan {
  const count = Math.max(0, Math.floor(clipCount));
  const duration = Math.max(0, Number.isFinite(durationSeconds) ? durationSeconds : 0);
  if (count === 0 || duration === 0) {
    return { windowStart: 0, windowEnd: 0, spacingSeconds: 0, mode: 'front_loaded', timestamps: [] };
  }
  const scaledFor30 = duration > 0 ? (count * 30) / duration : count;
  const fullLength = scaledFor30 >= 8;
  const windowEnd = fullLength ? duration : duration * 0.5;
  const spacingSeconds = Number((windowEnd / count).toFixed(2));
  const timestamps = Array.from({ length: count }, (_, i) => Number((i * spacingSeconds).toFixed(2)));
  return {
    windowStart: 0,
    windowEnd: Number(windowEnd.toFixed(2)),
    spacingSeconds,
    mode: fullLength ? 'full_length' : 'front_loaded',
    timestamps,
  };
}

/**
 * Reel 2 (jun_yuh): Keep static shots moving using start/end scale keyframes.
 * - zoom_in: enlarge end keyframe
 * - zoom_out: enlarge start keyframe
 */
export type ZoomKeyframe = {
  direction: 'zoom_in' | 'zoom_out';
  startScale: number;
  endScale: number;
};

export function staticShotZoomKeyframes(
  direction: 'zoom_in' | 'zoom_out' = 'zoom_in',
  intensity = 1.08,
): ZoomKeyframe {
  const peak = Math.min(1.25, Math.max(1.02, Number.isFinite(intensity) ? intensity : 1.08));
  return direction === 'zoom_in'
    ? { direction, startScale: 1, endScale: peak }
    : { direction, startScale: peak, endScale: 1 };
}

/**
 * Combined rule from both references:
 * cut tight (second-pass trim), front-load B-roll when limited, add subtle zooms to static clips, and caption everything.
 */
export const COMBINED_EDITING_PRINCIPLES = {
  secondPassTrim: true,
  frontLoadBrollWhenLimited: true,
  animateStaticShots: true,
  captionsAlwaysOnForSoundOff: true,
  wordByWordBounceReveal: true,
  singleDefaultFontWithEmphasisAccent: true,
} as const;

