/* Pure creator performance math (no network, no storage, no fabricated zeros). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LynxrCreatorMath = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const OUTLIER_THRESHOLD = 2.0;
  const MIN_BASELINE_SAMPLES = 3;

  const validCount = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
  const round2 = (n) => Math.round(n * 100) / 100;
  const round4 = (n) => Math.round(n * 10000) / 10000;

  function median(values) {
    const clean = (Array.isArray(values) ? values : [])
      .filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0)
      .sort((a, b) => a - b);
    if (!clean.length) return null;
    const mid = Math.floor(clean.length / 2);
    return clean.length % 2 === 1 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
  }

  function engagementRate(metrics) {
    const views = validCount(metrics && metrics.views);
    if (views === null || views <= 0) return null;
    const likes = validCount(metrics && metrics.likes);
    const comments = validCount(metrics && metrics.comments);
    const shares = validCount(metrics && metrics.shares);
    if (likes === null && comments === null && shares === null) return null;
    return round4(((likes ?? 0) + (comments ?? 0) + (shares ?? 0)) / views);
  }

  function outlierMultiple(views, baselineMedianViews) {
    const v = validCount(views);
    const base = validCount(baselineMedianViews);
    if (v === null || base === null || base <= 0) return null;
    return round2(v / base);
  }

  function scoreCreatorVideos(videos) {
    const list = Array.isArray(videos) ? videos : [];
    const viewValues = list.map((v) => validCount(v && v.views)).filter((v) => v !== null);
    const baselineReady = viewValues.length >= MIN_BASELINE_SAMPLES;
    const baselineMedianViews = baselineReady ? median(viewValues) : null;

    const scored = list.map((video) => {
      const views = validCount(video && video.views);
      const likes = validCount(video && video.likes);
      const comments = validCount(video && video.comments);
      const shares = validCount(video && video.shares);
      const eng = engagementRate({ views, likes, comments, shares });
      const mult = baselineReady ? outlierMultiple(views, baselineMedianViews) : null;
      return {
        ...video,
        views,
        likes,
        comments,
        shares,
        engagementRate: eng,
        outlierMultiple: mult,
        isOutlier: mult !== null && mult >= OUTLIER_THRESHOLD,
      };
    });

    const desc = (a, b, key) => (b[key] ?? -1) - (a[key] ?? -1);
    scored.sort((a, b) =>
      desc(a, b, 'outlierMultiple') ||
      desc(a, b, 'engagementRate') ||
      desc(a, b, 'views') ||
      desc(a, b, 'likes') ||
      String(a.id ?? a.key ?? '').localeCompare(String(b.id ?? b.key ?? ''))
    );

    return {
      baselineMedianViews,
      sampleSize: viewValues.length,
      baselineReady,
      videos: scored,
    };
  }

  function rankFormatSuggestions(videos) {
    const scored = scoreCreatorVideos(videos);
    const groups = new Map();

    for (const v of scored.videos) {
      const rawTag = typeof v.formatTag === 'string' ? v.formatTag.trim().toLowerCase() : '';
      if (!rawTag) continue;
      if (!groups.has(rawTag)) groups.set(rawTag, []);
      groups.get(rawTag).push(v);
    }

    const suggestions = [];
    for (const [formatTag, items] of groups.entries()) {
      const medViews = median(items.map((x) => x.views));
      const engs = items.map((x) => x.engagementRate).filter((x) => x !== null);
      const mults = items.map((x) => x.outlierMultiple).filter((x) => x !== null);
      const avgEng = engs.length ? round4(engs.reduce((s, x) => s + x, 0) / engs.length) : null;
      const avgMult = mults.length ? round2(mults.reduce((s, x) => s + x, 0) / mults.length) : null;
      const reasonParts = [];
      if (avgMult !== null) reasonParts.push(`${avgMult}x your median views`);
      else if (medViews !== null) reasonParts.push(`${Math.round(medViews).toLocaleString()} median views`);
      if (avgEng !== null) reasonParts.push(`${round2(avgEng * 100)}% avg engagement`);
      reasonParts.push(`across ${items.length} video${items.length === 1 ? '' : 's'}`);
      suggestions.push({
        formatTag,
        sampleSize: items.length,
        medianViews: medViews,
        avgEngagementRate: avgEng,
        avgOutlierMultiple: avgMult,
        reason: reasonParts.join(' · '),
      });
    }

    const desc = (a, b, key) => (b[key] ?? -1) - (a[key] ?? -1);
    suggestions.sort((a, b) =>
      desc(a, b, 'avgOutlierMultiple') ||
      desc(a, b, 'avgEngagementRate') ||
      desc(a, b, 'medianViews') ||
      b.sampleSize - a.sampleSize ||
      a.formatTag.localeCompare(b.formatTag)
    );

    return {
      baselineMedianViews: scored.baselineMedianViews,
      baselineReady: scored.baselineReady,
      suggestions,
    };
  }

  return {
    OUTLIER_THRESHOLD,
    MIN_BASELINE_SAMPLES,
    median,
    engagementRate,
    outlierMultiple,
    scoreCreatorVideos,
    rankFormatSuggestions,
  };
});
