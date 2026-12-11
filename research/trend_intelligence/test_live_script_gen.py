"""Deterministic tests for freshness cutoffs, missingness, A/B flag, and script-gen bridge."""

import unittest
from datetime import datetime, timezone

from research.trend_intelligence.live_retrieval import (
    BrandContext,
    LiveTrendRetriever,
    classify_freshness,
)
from research.trend_intelligence.models import VideoRecord
from research.trend_intelligence.script_gen_bridge import build_generation_context

REF_NOW = datetime(2026, 12, 11, 18, 0, 0, tzinfo=timezone.utc)


class TestLiveTrendScriptGeneration(unittest.TestCase):
    def test_exact_24h_48h_72h_utc_cutoffs(self) -> None:
        t_23h = classify_freshness("2026-12-10T18:06:00Z", "exact_source_timestamp", REF_NOW)
        t_25h = classify_freshness("2026-12-10T16:54:00Z", "exact_source_timestamp", REF_NOW)
        t_49h = classify_freshness("2026-12-09T16:54:00Z", "exact_source_timestamp", REF_NOW)
        t_73h = classify_freshness("2026-12-08T16:54:00Z", "exact_source_timestamp", REF_NOW)

        self.assertEqual((t_23h[0], t_23h[2]), ("live_0_24h", True))
        self.assertEqual((t_25h[0], t_25h[2]), ("live_24_48h", True))
        self.assertEqual((t_49h[0], t_49h[2]), ("live_48_72h", True))
        self.assertEqual((t_73h[0], t_73h[2]), ("historical_baseline", False))

    def test_newly_ingested_old_video_is_never_live_and_unknown_ts_excluded(self) -> None:
        old_ingested_today = VideoRecord(
            video_id="old_ingested",
            creator_id="c1",
            platform="tiktok",
            niche="skincare",
            published_at="2026-08-07T00:00:00Z",
            temporal_confidence="exact_source_timestamp",
            ingested_at="2026-12-11T17:00:00Z",
            transcript="Stop paying $85 for serum when this $11 bottle works.",
        )
        unknown_ts = VideoRecord(
            video_id="unk_ts",
            creator_id="c2",
            platform="tiktok",
            niche="skincare",
            published_at="2026-12-11T17:00:00Z",
            temporal_confidence="unknown",
            transcript="Stop paying $85 for serum when this $11 bottle works.",
        )
        pkg = LiveTrendRetriever(reference_now=REF_NOW).recommend(
            BrandContext(brand_name="Glow", niche="skincare", platform="tiktok"),
            [old_ingested_today, unknown_ts],
        )
        self.assertEqual(pkg.mode, "historical_fallback")
        self.assertFalse(pkg.is_current_trend)
        self.assertTrue(pkg.insufficient_recent_evidence)
        self.assertEqual(pkg.freshness_counts["live_0_24h"], 0)
        self.assertEqual(pkg.freshness_counts["historical_baseline"], 2)

    def test_live_retrieval_prioritizes_0_24h_and_handles_missing_metrics(self) -> None:
        v_0_24 = VideoRecord(
            video_id="v_24h",
            creator_id="c1",
            platform="tiktok",
            niche="skincare",
            published_at="2026-12-11T12:00:00Z",
            temporal_confidence="exact_source_timestamp",
            transcript="Stop paying $85 for vitamin C serum when this $11 pharmacy bottle works.",
            views=0,  # missing/unmeasured
        )
        v_48_72 = VideoRecord(
            video_id="v_60h",
            creator_id="c2",
            platform="tiktok",
            niche="skincare",
            published_at="2026-12-09T06:00:00Z",
            temporal_confidence="exact_source_timestamp",
            transcript="Instead of $90 for cream, try this $14 balm.",
            views=0,
        )
        pkg = LiveTrendRetriever(reference_now=REF_NOW).recommend(
            BrandContext(brand_name="Glow", niche="skincare", platform="tiktok"),
            [v_48_72, v_0_24],
        )
        self.assertEqual(pkg.mode, "live_trend")
        self.assertTrue(pkg.is_current_trend)
        self.assertEqual(pkg.citations[0].video_id, "v_24h")
        self.assertIn("missing_performance_metrics", pkg.uncertainty_notes)

    def test_niche_broadening_when_exact_niche_lacks_live_evidence(self) -> None:
        v1 = VideoRecord(
            video_id="coffee_1",
            creator_id="c1",
            platform="tiktok",
            niche="coffee",
            published_at="2026-12-11T10:00:00Z",
            temporal_confidence="exact_source_timestamp",
            transcript="Stop paying $7 for iced matcha when this $19 tin makes thirty cups.",
            views=50000,
        )
        v2 = VideoRecord(
            video_id="tech_1",
            creator_id="c2",
            platform="tiktok",
            niche="tech",
            published_at="2026-12-11T08:00:00Z",
            temporal_confidence="exact_source_timestamp",
            transcript="Instead of $180 for a light bar, this $24 lamp gives the same glow.",
            views=40000,
        )
        pkg = LiveTrendRetriever(reference_now=REF_NOW).recommend(
            BrandContext(brand_name="Glow", niche="skincare", platform="tiktok"),
            [v1, v2],
        )
        self.assertEqual(pkg.mode, "live_trend")
        self.assertTrue(pkg.broadened_niche)
        self.assertIn("niche_broadened_due_to_low_recent_volume", pkg.uncertainty_notes)

    def test_ab_feature_flag_and_process_adaptations_prompt_integration(self) -> None:
        v1 = VideoRecord(
            video_id="live_1",
            creator_id="c1",
            platform="tiktok",
            niche="skincare",
            published_at="2026-12-11T12:00:00Z",
            temporal_confidence="exact_source_timestamp",
            transcript="Stop paying $85 for serum when this $11 bottle works.",
            views=80000,
        )
        v2 = VideoRecord(
            video_id="live_2",
            creator_id="c2",
            platform="tiktok",
            niche="skincare",
            published_at="2026-12-11T06:00:00Z",
            temporal_confidence="exact_source_timestamp",
            transcript="Instead of $90 for cream, try this $14 balm.",
            views=60000,
        )
        brand = BrandContext(brand_name="Glow", niche="skincare", platform="tiktok", objective="conversions")

        ctx_a = build_generation_context(brand, [v1, v2], mode="baseline", reference_now=REF_NOW)
        self.assertEqual(ctx_a.experiment_arm, "A_baseline")
        self.assertEqual(ctx_a.prompt_block, "")

        ctx_b = build_generation_context(brand, [v1, v2], mode="trend_informed", reference_now=REF_NOW)
        self.assertEqual(ctx_b.experiment_arm, "B_trend_informed")
        self.assertIn("=== TREND & FORMAT INTELLIGENCE ===", ctx_b.prompt_block)
        self.assertIn("live_1", ctx_b.citation_video_ids)

        # Verify integration contract in pipeline/process_adaptations.py without requiring anthropic
        import ast
        from pathlib import Path

        pa_path = Path(__file__).resolve().parents[2] / "pipeline" / "process_adaptations.py"
        pa_src = pa_path.read_text(encoding="utf-8")
        ast.parse(pa_src)
        self.assertIn('TREND_IN_PROMPT = envcfg.get("TREND_IN_PROMPT", "0")', pa_src)
        self.assertIn('def adapt_prompt(a, brand, creator, brain=None, trend_block=""):', pa_src)
        self.assertIn("trend_block", pa_src)


if __name__ == "__main__":
    unittest.main()
