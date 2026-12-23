export type CreatorVideoMetrics = {
  id?: string;
  key?: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares?: number | null;
  formatTag?: string | null;
};

export type ScoredCreatorVideo<T extends CreatorVideoMetrics = CreatorVideoMetrics> = T & {
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  engagementRate: number | null;
  outlierMultiple: number | null;
  isOutlier: boolean;
};

export type FormatSuggestion = {
  formatTag: string;
  sampleSize: number;
  medianViews: number | null;
  avgEngagementRate: number | null;
  avgOutlierMultiple: number | null;
  reason: string;
};

export const OUTLIER_THRESHOLD: number;
export const MIN_BASELINE_SAMPLES: number;
export function median(values: Array<number | null | undefined>): number | null;
export function engagementRate(metrics: Pick<CreatorVideoMetrics, 'views' | 'likes' | 'comments' | 'shares'>): number | null;
export function outlierMultiple(views: number | null, baselineMedianViews: number | null): number | null;
export function scoreCreatorVideos<T extends CreatorVideoMetrics>(videos: T[]): {
  baselineMedianViews: number | null;
  sampleSize: number;
  baselineReady: boolean;
  videos: ScoredCreatorVideo<T>[];
};
export function rankFormatSuggestions<T extends CreatorVideoMetrics>(videos: T[]): {
  baselineMedianViews: number | null;
  baselineReady: boolean;
  suggestions: FormatSuggestion[];
};
