import { videoIdentity } from '../../shared/creator-showcase';
import { videoUrl } from './video-url';

export const MAX_BATCH_LINKS = 25;

export type BatchParseResult = {
  urls: string[];
  invalid: number;
  skippedDuplicates: number;
  truncated: boolean;
};

/** Extract, canonicalize, and deduplicate TikTok/Instagram video links from text or multiline paste. */
export function extractBatchVideoUrls(raw: string, limit: number = MAX_BATCH_LINKS): BatchParseResult {
  const max = Math.max(1, Math.min(limit, MAX_BATCH_LINKS));
  const urls: string[] = [];
  const seen = new Set<string>();
  let invalid = 0;
  let skippedDuplicates = 0;
  let truncated = false;

  const tokens = String(raw || '')
    .split(/[\s,;<>]+/)
    .map((t) => t.trim().replace(/[.)\]}"']+$/, ''))
    .filter(Boolean);

  for (const token of tokens) {
    let canonical: string;
    try {
      canonical = videoUrl(token);
    } catch {
      invalid++;
      continue;
    }
    const key = videoIdentity(canonical) ?? canonical;
    if (seen.has(key)) {
      skippedDuplicates++;
      continue;
    }
    if (urls.length >= max) {
      truncated = true;
      continue;
    }
    seen.add(key);
    urls.push(canonical);
  }

  return { urls, invalid, skippedDuplicates, truncated };
}
