"""Unit tests for Trend Intelligence V2."""

import unittest
from datetime import datetime, timezone

from research.trend_intelligence.clustering import IncrementalTrendClusterer
from research.trend_intelligence.concept_extractor import extract_concept
from research.trend_intelligence.embeddings import LocalTfidfCharNgramEmbedder
from research.trend_intelligence.evaluation import run_modality_evaluation
from research.trend_intelligence.ranking import TrendPerformanceRanker
from research.trend_intelligence.synthetic_dataset import load_synthetic_benchmark


class TestTrendIntelligenceV2(unittest.TestCase):
    def setUp(self) -> None:
        self.videos = load_synthetic_benchmark()
        self.videos_by_id = {v.video_id: v for v in self.videos}

    def test_transcript_beats_caption_and_multimodal_beats_transcript(self) -> None:
        cap_res, _ = run_modality_evaluation(self.videos, mode="caption")
        tx_res, _ = run_modality_evaluation(self.videos, mode="transcript")
        mm_res, _ = run_modality_evaluation(self.videos, mode="multimodal")

        self.assertGreater(tx_res.pairwise_f1, cap_res.pairwise_f1)
        self.assertGreaterEqual(mm_res.pairwise_f1, tx_res.pairwise_f1)
        self.assertEqual(mm_res.pairwise_f1, 1.0)

    def test_incremental_clustering_preserves_provenance_and_derivatives(self) -> None:
        concepts = [extract_concept(v, mode="multimodal") for v in self.videos]
        embedder = LocalTfidfCharNgramEmbedder()
        embedder.fit([c.concept_text for c in concepts])

        clusterer = IncrementalTrendClusterer(similarity_threshold=0.24)
        for v, c in zip(self.videos, concepts):
            clusterer.add_video(v, c, embedder.embed(c.concept_text))

        clusters = clusterer.get_clusters(min_members=2)
        self.assertEqual(len(clusters), 4)

        price_cluster = next(
            c for c in clusters if c.concept_label == "price_anchor_under_x"
        )
        self.assertEqual(price_cluster.scope, "cross_niche_pattern")
        self.assertEqual(price_cluster.seed_video_id, "vid_001")
        roles = [m.role for m in price_cluster.members]
        self.assertEqual(roles[0], "seed")
        self.assertIn("cross_niche_adaptation", roles)

    def test_ranking_prefers_accelerating_over_older_trend(self) -> None:
        _, clusters = run_modality_evaluation(self.videos, mode="multimodal")
        multi = [c for c in clusters if len(c.members) >= 2]
        ranker = TrendPerformanceRanker(
            reference_now=datetime(2026, 12, 10, 12, 0, 0, tzinfo=timezone.utc)
        )
        ranked = ranker.rank(multi, self.videos_by_id)
        self.assertEqual(ranked[0].concept_label, "price_anchor_under_x")
        self.assertEqual(ranked[-1].concept_label, "pov_client_objection")
        self.assertGreater(ranked[0].acceleration_score, ranked[-1].acceleration_score)


if __name__ == "__main__":
    unittest.main()
