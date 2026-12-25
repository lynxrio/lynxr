/**
 * Freshness-aware sound trend velocity engine for permitted Instagram & TikTok observations.
 * Rules:
 * - Age is ALWAYS computed from original `publishedAt` (UTC), never ingestion/observation time.
 * - Freshness windows: 0-24h (priority 1), 24-48h (priority 2), 48-72h (priority 3), >72h (historical_baseline).
 * - Velocity requires >= 2 valid observations separated by >= 0.25h; single snapshots are never labeled trending.
 * - Missing metrics (null/undefined) stay null and are never coerced to 0.
 * - Instagram and TikTok sound signals are ranked independently per platform (never merged as identical metrics).
 */

export type SoundPlatform = 'tiktok' | 'instagram';
export type FreshnessBucket = '0_24h' | '24_48h' | '48_72h' | 'historical_baseline';
export type TrendSignalState = 'rising' | 'steady' | 'cooling' | 'insufficient_observations' | 'historical_only';

export type SoundObservation = {
  platform: SoundPlatform;
  audioId: string;
  audioTitle?: string | null;
  publishedAt: string; // ISO-8601 UTC
  observedAt: string; // ISO-8601 UTC
  videoCount: number | null;
  playCount: number | null;
  sourceKind: 'official_api' | 'authorized_creator' | 'licensed_dataset';
  provenanceRef: string;
};

export type RankedSoundTrend = {
  platform: SoundPlatform;
  audioId: string;
  audioTitle: string | null;
  publishedAt: string;
  ageHours: number;
  freshness: FreshnessBucket;
  priority: 1 | 2 | 3 | 4;
  observationCount: number;
  spanHours: number;
  latestVideoCount: number | null;
  latestPlayCount: number | null;
  videoVelocityPerHour: number | null;
  playVelocityPerHour: number | null;
  state: TrendSignalState;
  provenanceRefs: string[];
};

const HOUR_MS = 3_600_000;
const MIN_SPAN_HOURS = 0.25;

export function classifySoundFreshness(publishedAtIso: string, nowIso: string): { bucket: FreshnessBucket; priority: 1 | 2 | 3 | 4; ageHours: number } {
  const pubMs = Date.parse(publishedAtIso);
  const nowMs = Date.parse(nowIso);
  if (!Number.isFinite(pubMs) || !Number.isFinite(nowMs)) {
    throw new Error('Invalid UTC timestamp for sound freshness.');
  }
  const ageHours = Math.max(0, (nowMs - pubMs) / HOUR_MS);
  if (ageHours <= 24) return { bucket: '0_24h', priority: 1, ageHours };
  if (ageHours <= 48) return { bucket: '24_48h', priority: 2, ageHours };
  if (ageHours <= 72) return { bucket: '48_72h', priority: 3, ageHours };
  return { bucket: 'historical_baseline', priority: 4, ageHours };
}

function velocity(first: number | null, last: number | null, spanHours: number): number | null {
  if (first === null || last === null || !Number.isFinite(first) || !Number.isFinite(last)) return null;
  if (spanHours < MIN_SPAN_HOURS) return null;
  return (last - first) / spanHours;
}

export function rankSoundTrends(observations: SoundObservation[], nowIso: string, platform?: SoundPlatform): RankedSoundTrend[] {
  const grouped = new Map<string, SoundObservation[]>();
  for (const obs of observations) {
    if (platform && obs.platform !== platform) continue;
    if (!obs.audioId.trim() || !Number.isFinite(Date.parse(obs.publishedAt)) || !Number.isFinite(Date.parse(obs.observedAt))) continue;
    const key = `${obs.platform}:${obs.audioId}`;
    const list = grouped.get(key) ?? [];
    list.push(obs);
    grouped.set(key, list);
  }

  const ranked: RankedSoundTrend[] = [];
  for (const rows of grouped.values()) {
    rows.sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt));
    const first = rows[0]!;
    const latest = rows[rows.length - 1]!;
    // Oldest known original publication timestamp prevents newly re-ingested old audio from posing as fresh.
    const earliestPubMs = Math.min(...rows.map(r => Date.parse(r.publishedAt)));
    const earliestPubIso = new Date(earliestPubMs).toISOString();
    const { bucket, priority, ageHours } = classifySoundFreshness(earliestPubIso, nowIso);
    const spanHours = rows.length >= 2 ? (Date.parse(latest.observedAt) - Date.parse(first.observedAt)) / HOUR_MS : 0;

    const videoVelocityPerHour = rows.length >= 2 ? velocity(first.videoCount, latest.videoCount, spanHours) : null;
    const playVelocityPerHour = rows.length >= 2 ? velocity(first.playCount, latest.playCount, spanHours) : null;

    let state: TrendSignalState;
    if (bucket === 'historical_baseline') {
      state = 'historical_only';
    } else if (rows.length < 2 || spanHours < MIN_SPAN_HOURS || (videoVelocityPerHour === null && playVelocityPerHour === null)) {
      state = 'insufficient_observations';
    } else {
      const primaryVelocity = videoVelocityPerHour ?? playVelocityPerHour ?? 0;
      state = primaryVelocity > 0 ? 'rising' : primaryVelocity < 0 ? 'cooling' : 'steady';
    }

    ranked.push({
      platform: latest.platform,
      audioId: latest.audioId,
      audioTitle: latest.audioTitle ?? first.audioTitle ?? null,
      publishedAt: earliestPubIso,
      ageHours: Math.round(ageHours * 100) / 100,
      freshness: bucket,
      priority,
      observationCount: rows.length,
      spanHours: Math.round(spanHours * 100) / 100,
      latestVideoCount: latest.videoCount,
      latestPlayCount: latest.playCount,
      videoVelocityPerHour: videoVelocityPerHour === null ? null : Math.round(videoVelocityPerHour * 100) / 100,
      playVelocityPerHour: playVelocityPerHour === null ? null : Math.round(playVelocityPerHour * 100) / 100,
      state,
      provenanceRefs: [...new Set(rows.map(r => r.provenanceRef))],
    });
  }

  return ranked.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const aRising = a.state === 'rising' ? 0 : a.state === 'steady' ? 1 : 2;
    const bRising = b.state === 'rising' ? 0 : b.state === 'steady' ? 1 : 2;
    if (aRising !== bRising) return aRising - bRising;
    return (b.videoVelocityPerHour ?? b.playVelocityPerHour ?? -Infinity) - (a.videoVelocityPerHour ?? a.playVelocityPerHour ?? -Infinity);
  });
}
