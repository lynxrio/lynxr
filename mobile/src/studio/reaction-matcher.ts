export type ReactionMood =
  | 'shock'
  | 'laugh'
  | 'facepalm'
  | 'win'
  | 'confused'
  | 'wait'
  | 'hype'
  | 'deadpan'
  | 'emphasis'
  | 'celebrate';

export type BeatRole = 'hook' | 'punchline' | 'transition' | 'reaction' | 'cta';

export type ReactionAsset = {
  id: string;
  title: string;
  mood: ReactionMood;
  beatRole: BeatRole;
  durationMs: number;
  width: number;
  height: number;
  mimeType: 'image/gif' | 'image/webp' | 'video/mp4';
  url: string;
  licenseSource: 'own_original' | 'giphy_api' | 'klipy_api' | 'tenor_api' | 'licensed_pack';
  rightsVerified: boolean;
};

export type TimedSegment = {
  startMs: number;
  endMs: number;
  text: string;
};

export type ReactionSuggestion = {
  id: string;
  assetId: string;
  mood: ReactionMood;
  beatRole: BeatRole;
  startMs: number;
  endMs: number;
  reason: string;
  status: 'proposed' | 'accepted' | 'rejected';
};

const MAX_SUGGESTION_MS = 2500;

const CUE_RULES: Array<{ mood: ReactionMood; beatRole: BeatRole; pattern: RegExp; reason: string }> = [
  { mood: 'shock', beatRole: 'hook', pattern: /\b(no way|literally shocked|plot twist|unbelievable|wait what)\b/i, reason: 'Matched shock cue in spoken line' },
  { mood: 'facepalm', beatRole: 'reaction', pattern: /\b(mistake|rookie error|messed up|regret|bad idea|never do this)\b/i, reason: 'Matched mistake/facepalm cue' },
  { mood: 'confused', beatRole: 'reaction', pattern: /\b(confused|makes no sense|huh|why would|don't get it)\b/i, reason: 'Matched confusion cue' },
  { mood: 'laugh', beatRole: 'punchline', pattern: /\b(hilarious|cracked up|laughing|funny|joke)\b/i, reason: 'Matched humor cue' },
  { mood: 'win', beatRole: 'cta', pattern: /\b(game changer|finally worked|doubled|best decision|nailed it)\b/i, reason: 'Matched win/payoff cue' },
  { mood: 'wait', beatRole: 'transition', pattern: /\b(hold on|before you|stop scrolling|hear me out)\b/i, reason: 'Matched attention-hold cue' },
  { mood: 'hype', beatRole: 'hook', pattern: /\b(insane|wild|unreal|obsessed|let's go)\b/i, reason: 'Matched high-energy cue' },
];

/**
 * Deterministically propose rights-verified reaction GIF/meme overlays for
 * transcript segments. Always reversible (`proposed` -> `accepted` / `rejected`).
 */
export function suggestReactionCues(
  segments: TimedSegment[],
  assets: ReactionAsset[],
  maxSuggestions = 4,
): ReactionSuggestion[] {
  const verified = assets.filter((a) => a.rightsVerified === true && a.durationMs > 0);
  if (!verified.length || !segments.length || maxSuggestions <= 0) return [];

  const out: ReactionSuggestion[] = [];
  const usedAssets = new Set<string>();

  for (let i = 0; i < segments.length && out.length < maxSuggestions; i++) {
    const seg = segments[i]!;
    if (!seg.text || seg.endMs <= seg.startMs) continue;
    for (const rule of CUE_RULES) {
      if (!rule.pattern.test(seg.text)) continue;
      const asset =
        verified.find((a) => a.mood === rule.mood && a.beatRole === rule.beatRole && !usedAssets.has(a.id)) ??
        verified.find((a) => a.mood === rule.mood && !usedAssets.has(a.id));
      if (!asset) continue;
      usedAssets.add(asset.id);
      const duration = Math.min(MAX_SUGGESTION_MS, asset.durationMs, seg.endMs - seg.startMs);
      out.push({
        id: `rx:${i}:${asset.id}`,
        assetId: asset.id,
        mood: rule.mood,
        beatRole: rule.beatRole,
        startMs: seg.startMs,
        endMs: seg.startMs + Math.max(300, duration),
        reason: rule.reason,
        status: 'proposed',
      });
      break;
    }
  }

  return out;
}
