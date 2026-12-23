import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  median,
  engagementRate,
  outlierMultiple,
  scoreCreatorVideos,
  rankFormatSuggestions,
} from '../../shared/creator-math';

test('median and engagementRate preserve nulls without fabricating zeros', () => {
  assert.equal(median([]), null);
  assert.equal(median([100, 300, 200]), 200);
  assert.equal(median([100, 200, 300, 400]), 250);
  assert.equal(engagementRate({ views: 0, likes: 10, comments: 2 }), null);
  assert.equal(engagementRate({ views: 1000, likes: null, comments: null }), null);
  assert.equal(engagementRate({ views: 1000, likes: 80, comments: 15, shares: 5 }), 0.1);
  assert.equal(outlierMultiple(3500, 1000), 3.5);
  assert.equal(outlierMultiple(3500, 0), null);
});

test('scoreCreatorVideos flags true outliers only with sufficient baseline', () => {
  const small = scoreCreatorVideos([
    { id: 'a', views: 500, likes: 20, comments: 1 },
    { id: 'b', views: 5000, likes: 200, comments: 10 },
  ]);
  assert.equal(small.baselineReady, false);
  assert.equal(small.videos[0]!.outlierMultiple, null);

  const scored = scoreCreatorVideos([
    { id: 'a', views: 1000, likes: 50, comments: 5, formatTag: 'storytime' },
    { id: 'b', views: 1200, likes: 60, comments: 6, formatTag: 'storytime' },
    { id: 'c', views: 3600, likes: 360, comments: 36, formatTag: 'problem-solution' },
  ]);
  assert.equal(scored.baselineReady, true);
  assert.equal(scored.baselineMedianViews, 1200);
  assert.equal(scored.videos[0]!.id, 'c');
  assert.equal(scored.videos[0]!.outlierMultiple, 3);
  assert.equal(scored.videos[0]!.isOutlier, true);

  const formats = rankFormatSuggestions([
    { id: 'a', views: 1000, likes: 50, comments: 5, formatTag: 'storytime' },
    { id: 'b', views: 1200, likes: 60, comments: 6, formatTag: 'storytime' },
    { id: 'c', views: 3600, likes: 360, comments: 36, formatTag: 'problem-solution' },
  ]);
  assert.equal(formats.suggestions[0]!.formatTag, 'problem-solution');
  assert.match(formats.suggestions[0]!.reason, /3x your median views/);
});
