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

    def test_end_to_end_fill_adaptation_mocked_model_arm_a_vs_arm_b(self) -> None:
        import sys
        import types
        from pathlib import Path

        pipeline_dir = str(Path(__file__).resolve().parents[2] / "pipeline")
        if pipeline_dir not in sys.path:
            sys.path.insert(0, pipeline_dir)

        # Minimal stub for anthropic so process_adaptations imports offline without paid SDK
        if "anthropic" not in sys.modules:
            fake_ant = types.ModuleType("anthropic")
            fake_ant.Anthropic = lambda *a, **kw: None
            sys.modules["anthropic"] = fake_ant

        import process_adaptations as pa

        captured_prompts = []
        orig_structured = pa.structured
        orig_flag = pa.TREND_IN_PROMPT

        def fake_structured(client, system, schema, user_prompt):
            captured_prompts.append((system, user_prompt))
            return {
                "fit": 0.9,
                "fit_reason": "Strong match",
                "hook": "Stop paying $85 for serum",
                "beats": [{"beat": "hook", "say": "Stop paying $85", "do": "Hold bottle", "show": "$85 vs $11"}],
                "cta": "Link in bio",
                "caption": "Save your money",
            }

        pa.structured = fake_structured
        try:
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

            def make_entry():
                return {
                    "id": "ad_test_1",
                    "brandId": "b_1",
                    "source": {
                        "url": "https://www.tiktok.com/@c/video/123",
                        "platform": "tiktok",
                        "transcript": "Original source transcript",
                    },
                    "format": {"beats": [{"beat": "hook", "seconds": "0-3"}]},
                }

            creator_data = {
                "id": "creator_uuid_1",
                "brands": [{"id": "b_1", "name": "Glow", "niche": "skincare", "goal": "conversions"}],
            }

            # 1. Arm A (baseline)
            pa.TREND_IN_PROMPT = "0"
            a_base = make_entry()
            pa.fill_adaptation(
                a_base, creator_data, aclient=object(), notes=[], timings={},
                trend_records=[v1, v2], reference_now=REF_NOW,
            )
            self.assertNotIn("=== TREND & FORMAT INTELLIGENCE ===", captured_prompts[-1][1])
            self.assertNotIn("trendUsed", a_base)

            # 2. Arm B (trend_informed with live <=72h evidence)
            pa.TREND_IN_PROMPT = "all"
            a_trend = make_entry()
            pa.fill_adaptation(
                a_trend, creator_data, aclient=object(), notes=[], timings={},
                trend_records=[v1, v2], reference_now=REF_NOW,
            )
            self.assertEqual(captured_prompts[0][0], captured_prompts[1][0])  # ADAPT_SYSTEM unchanged
            self.assertIn("=== TREND & FORMAT INTELLIGENCE ===", captured_prompts[-1][1])
            self.assertIn("LIVE TREND EVIDENCE (published <= 72h UTC)", captured_prompts[-1][1])
            self.assertIn("live_1", captured_prompts[-1][1])
            self.assertEqual(a_trend["trendUsed"]["arm"], "B_trend_informed")
            self.assertEqual(a_trend["trendUsed"]["mode"], "live_trend")
            self.assertTrue(a_trend["trendUsed"]["isCurrentTrend"])
            self.assertIn("live_1", a_trend["trendUsed"]["citationIds"])

            # 3. Arm B with zero live records -> honest historical_fallback
            a_empty = make_entry()
            pa.fill_adaptation(
                a_empty, creator_data, aclient=object(), notes=[], timings={},
                trend_records=[], reference_now=REF_NOW,
            )
            self.assertEqual(a_empty["trendUsed"]["mode"], "historical_fallback")
            self.assertFalse(a_empty["trendUsed"]["isCurrentTrend"])
            self.assertEqual(a_empty["trendUsed"]["citationIds"], [])

            # 4. Deterministic AB assignment
            pa.TREND_IN_PROMPT = "ab"
            arm1 = pa.trend_experiment_arm("creator_uuid_1")
            arm2 = pa.trend_experiment_arm("creator_uuid_1")
            self.assertEqual(arm1, arm2)
            self.assertIn(arm1, ("A_baseline", "B_trend_informed"))
        finally:
            pa.structured = orig_structured
            pa.TREND_IN_PROMPT = orig_flag


if __name__ == "__main__":
    unittest.main()

    def test_youtube_atom_parser_and_local_trend_store_snapshots(self) -> None:
        from tempfile import TemporaryDirectory
        from pathlib import Path
        from research.trend_intelligence.recent_pipeline import (
            LocalTrendStore,
            classify_momentum_evidence,
            parse_youtube_atom_feed,
        )

        xml_sample = """<?xml version="1.0" encoding="UTF-8"?>
        <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom">
          <entry>
            <yt:videoId>yt_live_1</yt:videoId>
            <title>Stop paying $85 for serum</title>
            <link rel="alternate" href="https://www.youtube.com/watch?v=yt_live_1"/>
            <author><name>CreatorYT</name></author>
            <published>2026-12-11T12:00:00+00:00</published>
          </entry>
        </feed>"""

        recs = parse_youtube_atom_feed(xml_sample, niche="skincare")
        self.assertEqual(len(recs), 1)
        self.assertEqual(recs[0].video_id, "yt_live_1")
        self.assertEqual(recs[0].temporal_confidence, "exact_source_timestamp")
        self.assertEqual(recs[0].published_at, "2026-12-11T12:00:00Z")

        with TemporaryDirectory() as tmp:
            store_path = Path(tmp) / "store.json"
            store = LocalTrendStore(store_path)
            recs[0].views = 1000
            store.upsert(recs[0], source_provider="youtube_atom_feed", observed_at="2026-12-11T13:00:00Z")
            self.assertEqual(
                classify_momentum_evidence(recs[0], store.items["youtube:yt_live_1"].snapshots, REF_NOW),
                "newly_published",
            )
            recs[0].views = 5500
            store.upsert(recs[0], source_provider="youtube_atom_feed", observed_at="2026-12-11T16:00:00Z")
            self.assertEqual(
                classify_momentum_evidence(recs[0], store.items["youtube:yt_live_1"].snapshots, REF_NOW),
                "rapidly_growing",
            )
            store.save()
            reloaded = LocalTrendStore(store_path)
            self.assertEqual(len(reloaded.get_records()), 1)
            self.assertEqual(len(reloaded.items["youtube:yt_live_1"].snapshots), 2)
