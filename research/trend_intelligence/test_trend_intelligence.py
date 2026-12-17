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


class TestTrendIntelligenceV2Audit(unittest.TestCase):
    def test_embedding_cache_versioning_on_refit(self) -> None:
        embedder = LocalTfidfCharNgramEmbedder()
        embedder.fit(["stop paying $85 for serum"])
        v1_key = embedder._cache_key("stop paying $85")
        v1_ver = embedder.corpus_version

        embedder.fit(["stop paying $85 for serum", "unpopular opinion receipts"])
        v2_key = embedder._cache_key("stop paying $85")
        v2_ver = embedder.corpus_version

        self.assertNotEqual(v1_ver, v2_ver)
        self.assertNotEqual(v1_key, v2_key)

    def test_ranking_prevents_publication_time_leakage(self) -> None:
        from research.trend_intelligence.synthetic_dataset import load_heldout_benchmark

        videos = load_heldout_benchmark()
        videos_by_id = {v.video_id: v for v in videos}
        _, clusters = run_modality_evaluation(videos, mode="multimodal")
        multi = [c for c in clusters if len(c.members) >= 2]

        full_ranked = TrendPerformanceRanker(
            reference_now=datetime(2026, 12, 10, 12, 0, 0, tzinfo=timezone.utc)
        ).rank(multi, videos_by_id)
        full_price = next(r for r in full_ranked if r.concept_label == "price_anchor_under_x")

        # Set reference_now before vid_003/vid_004/vid_016
        early_now = datetime(2026, 12, 5, 0, 0, 0, tzinfo=timezone.utc)
        ranked = TrendPerformanceRanker(reference_now=early_now).rank(multi, videos_by_id)
        price_rank = next(r for r in ranked if r.concept_label == "price_anchor_under_x")
        self.assertLess(price_rank.member_count, full_price.member_count)

    def test_four_modalities_on_heldout_benchmark(self) -> None:
        from research.trend_intelligence.synthetic_dataset import load_heldout_benchmark

        videos = load_heldout_benchmark()
        cap, _ = run_modality_evaluation(videos, mode="caption")
        tx, _ = run_modality_evaluation(videos, mode="transcript")
        vis, _ = run_modality_evaluation(videos, mode="visual")
        mm, _ = run_modality_evaluation(videos, mode="multimodal")

        self.assertGreater(tx.pairwise_f1, cap.pairwise_f1)
        self.assertGreater(vis.pairwise_f1, cap.pairwise_f1)
        self.assertGreaterEqual(mm.pairwise_f1, tx.pairwise_f1)


class TestTrendIntelligenceV2Robustness(unittest.TestCase):
    def test_incremental_clustering_idempotent_on_duplicate_video(self) -> None:
        from research.trend_intelligence.models import VideoRecord

        v1 = VideoRecord(
            video_id="dup_1",
            creator_id="c1",
            platform="tiktok",
            niche="skincare",
            published_at="2026-12-01T00:00:00Z",
            transcript="Stop paying $85 for serum when this $11 bottle works.",
        )
        c1 = extract_concept(v1, mode="transcript")
        emb = LocalTfidfCharNgramEmbedder()
        emb.fit([c1.concept_text])
        vec = emb.embed(c1.concept_text)

        cl = IncrementalTrendClusterer(similarity_threshold=0.24)
        cl.add_video(v1, c1, vec)
        cl.add_video(v1, c1, vec)
        self.assertEqual(len(cl.clusters["trend_0001"].members), 1)

    def test_chronological_seed_promotion_demotes_old_seed(self) -> None:
        from research.trend_intelligence.models import VideoRecord

        v_later = VideoRecord(
            video_id="v_later",
            creator_id="c1",
            platform="tiktok",
            niche="skincare",
            published_at="2026-12-05T00:00:00Z",
            transcript="Stop paying $85 for serum when this $11 bottle works.",
        )
        v_earlier = VideoRecord(
            video_id="v_earlier",
            creator_id="c2",
            platform="tiktok",
            niche="skincare",
            published_at="2026-12-01T00:00:00Z",
            transcript="Stop paying $85 for serum when this $11 bottle works.",
        )
        emb = LocalTfidfCharNgramEmbedder()
        c_later = extract_concept(v_later, mode="transcript")
        c_earlier = extract_concept(v_earlier, mode="transcript")
        emb.fit([c_later.concept_text, c_earlier.concept_text])

        cl = IncrementalTrendClusterer(similarity_threshold=0.24)
        cl.add_video(v_later, c_later, emb.embed(c_later.concept_text))
        cl.add_video(v_earlier, c_earlier, emb.embed(c_earlier.concept_text))

        members = cl.clusters["trend_0001"].members
        self.assertEqual(cl.clusters["trend_0001"].seed_video_id, "v_earlier")
        self.assertEqual(members[0].role, "seed")
        self.assertEqual(members[1].role, "direct_derivative")

    def test_two_stage_returns_uncertain_for_borderline_candidate(self) -> None:
        from research.trend_intelligence.models import VideoRecord
        from research.trend_intelligence.two_stage import evaluate_two_stage

        v_seed = VideoRecord(
            video_id="s1",
            creator_id="c1",
            platform="tiktok",
            niche="skincare",
            published_at="2026-12-01T00:00:00Z",
            transcript="Stop paying $85 for serum when this $11 bottle works.",
        )
        v_cand = VideoRecord(
            video_id="c1",
            creator_id="c2",
            platform="tiktok",
            niche="skincare",
            published_at="2026-12-02T00:00:00Z",
            transcript="Here is everything in my $85 travel skincare pouch.",
        )
        emb = LocalTfidfCharNgramEmbedder()
        c_seed = extract_concept(v_seed, mode="transcript")
        c_cand = extract_concept(v_cand, mode="transcript")
        emb.fit([c_seed.concept_text, c_cand.concept_text])

        cl = IncrementalTrendClusterer(similarity_threshold=0.24)
        v_seed_vec = emb.embed(c_seed.concept_text)
        cl.add_video(v_seed, c_seed, v_seed_vec)

        decision = evaluate_two_stage(
            v_cand,
            c_cand,
            emb.embed(c_cand.concept_text),
            cl.clusters,
            {"s1": c_seed},
            {"s1": v_seed_vec},
            retrieval_threshold=0.0,
            verify_threshold=0.75,
        )
        self.assertEqual(decision.outcome, "uncertain")


class TestMultimodalArchitectureAndContamination(unittest.TestCase):
    def test_lyrics_excluded_from_narrative_clustering(self) -> None:
        from research.trend_intelligence.models import VideoRecord
        from research.trend_intelligence.narrative_intelligence import NarrativeIntelligence

        v_lyric = VideoRecord(
            video_id="lyr_1",
            creator_id="c1",
            platform="tiktok",
            niche="music",
            published_at="2026-12-01T00:00:00Z",
            transcript="Oh because my head is full of poison and my heart is full of doubt",
        )
        res = NarrativeIntelligence().analyze(v_lyric)
        self.assertEqual(res.speech_kind, "song_lyrics_suspected")
        self.assertFalse(res.is_narrative_eligible)
        self.assertEqual(res.narrative_trend_id, "nar_unassigned")

    def test_music_intelligence_standalone_and_generic_filtering(self) -> None:
        from research.trend_intelligence.music_intelligence import MusicIntelligence, normalize_audio_identity

        m = MusicIntelligence()
        m.add(normalize_audio_identity("v1", "Original Audio"), "c1", "skincare", "tiktok", "2026-12-01")
        m.add(normalize_audio_identity("v2", "Voiceover"), "c2", "fitness", "tiktok", "2026-12-01")
        for i, c in enumerate(["c1", "c2", "c3"]):
            m.add(
                normalize_audio_identity(f"s{i}", "Chopin Nocturne No. 2 Piano Mono"),
                c,
                f"niche_{i}",
                "tiktok",
                f"2026-12-0{i+1}",
            )
        trends = m.get_audio_trends(min_videos=3)
        self.assertEqual(len(trends), 1)
        self.assertEqual(trends[0].track_title, "Chopin Nocturne No. 2 Piano Mono")
        self.assertEqual(trends[0].unique_creators, 3)
        self.assertEqual(trends[0].commercial_use_status, "unknown")

    def test_fusion_supports_partial_modalities_and_substitutions(self) -> None:
        from research.trend_intelligence.fusion_engine import MultimodalFusionEngine
        from research.trend_intelligence.models import VideoRecord

        v1 = VideoRecord(
            video_id="f1",
            creator_id="c1",
            platform="tiktok",
            niche="skincare",
            published_at="2026-12-01T00:00:00Z",
            transcript="Stop paying $85 for serum when this $11 bottle works.",
            on_screen_text="side by side comparison",
        )
        v2 = VideoRecord(
            video_id="f2",
            creator_id="c2",
            platform="tiktok",
            niche="coffee",
            published_at="2026-12-02T00:00:00Z",
            transcript="Stop paying $7 for matcha when this $19 tin works.",
            on_screen_text="side by side comparison",
        )
        engine = MultimodalFusionEngine()
        engine.process_video(v1, audio_trend="Yacht Club")
        engine.process_video(v2, audio_trend="Yacht Club")
        combos = engine.summarize_combinations({"f1": v1, "f2": v2}, min_videos=2)
        self.assertEqual(len(combos), 1)
        self.assertEqual(combos[0].modality_mode, "tri_modal")
        self.assertIn("swappable", combos[0].substitutable_recommendation)


class TestDataFidelityAndAudioResolution(unittest.TestCase):
    def test_platform_scoped_sound_id_vs_provisional_title(self) -> None:
        from research.trend_intelligence.music_intelligence import normalize_audio_identity

        scoped = normalize_audio_identity(
            "v1", "Yacht Club", platform="tiktok", music_id="7443464289"
        )
        prov = normalize_audio_identity(
            "v2", "Yacht Club", platform="tiktok"
        )
        self.assertEqual(scoped.identity_tier, "platform_sound_id")
        self.assertEqual(scoped.platform_sound_id, "tiktok:7443464289")
        self.assertEqual(prov.identity_tier, "provisional_title")
        self.assertNotEqual(scoped.canonical_audio_id, prov.canonical_audio_id)
        self.assertEqual(scoped.commercial_use_status, "unknown")

    def test_apify_music_meta_extractor_preserves_all_fields(self) -> None:
        from research.trend_intelligence.music_intelligence import extract_music_from_apify_item

        item = {
            "id": "123",
            "musicMeta": {
                "musicId": "999888",
                "musicName": "Test Remix (Sped Up)",
                "musicAuthor": "DJ Test",
                "musicOriginal": False,
                "playUrl": "https://example.com/audio.mp3",
            },
        }
        extracted = extract_music_from_apify_item(item)
        self.assertEqual(extracted["music_id"], "999888")
        self.assertEqual(extracted["music_author"], "DJ Test")
        self.assertFalse(extracted["music_original"])
        self.assertEqual(extracted["music_url"], "https://example.com/audio.mp3")

    def test_music_intelligence_idempotency_and_acceleration_flag(self) -> None:
        from research.trend_intelligence.models import VideoRecord
        from research.trend_intelligence.music_intelligence import MusicIntelligence

        ms = MusicIntelligence(reference_now=datetime(2026, 12, 11, tzinfo=timezone.utc))
        for i in range(3):
            v = VideoRecord(
                video_id=f"hist_{i}",
                creator_id=f"c_{i}",
                platform="tiktok",
                niche="skincare",
                published_at="2026-08-07T00:00:00Z",
                audio_trend="Chopin Nocturne No. 2 Piano Mono",
            )
            ms.add_record(v)
            ms.add_record(v)  # Duplicate ingestion must be idempotent

        trends = ms.get_audio_trends(min_videos=3)
        self.assertEqual(len(trends), 1)
        self.assertEqual(trends[0].video_count, 3)
        self.assertEqual(trends[0].acceleration_score, 0.0)
        self.assertEqual(trends[0].acceleration_state, "unavailable")
        self.assertIn("acceleration_unavailable", trends[0].uncertainty_notes)

    def test_visual_granularity_distinguishes_broad_vs_specific(self) -> None:
        from research.trend_intelligence.models import VideoRecord
        from research.trend_intelligence.visual_intelligence import VisualIntelligence

        vi = VisualIntelligence()
        broad = vi.analyze(
            VideoRecord(
                video_id="vb",
                creator_id="c1",
                platform="tiktok",
                niche="fitness",
                published_at="2026-12-01",
                on_screen_text="talking head",
            )
        )
        specific = vi.analyze(
            VideoRecord(
                video_id="vs",
                creator_id="c2",
                platform="tiktok",
                niche="skincare",
                published_at="2026-12-01",
                on_screen_text="before and after transformation",
            )
        )
        self.assertEqual(broad.format_granularity, "broad_category")
        self.assertEqual(specific.format_granularity, "specific_creative_trend")


class TestSourceFidelityAndApifyAdapter(unittest.TestCase):
    def test_apify_adapter_preserves_music_and_timestamps_for_tt_ig_yt(self) -> None:
        from research.trend_intelligence.apify_adapter import normalize_apify_item
        from research.trend_intelligence.fusion_engine import MultimodalFusionEngine

        tt_raw = {
            "id": "tt_1",
            "text": "Stop paying $85 for serum",
            "createTimeISO": "2026-12-01T10:00:00.000Z",
            "playCount": 50000,
            "diggCount": 4000,
            "authorMeta": {"name": "creator_tt", "fans": 12000},
            "musicMeta": {
                "musicId": "777111",
                "musicName": "Yacht Club",
                "musicAuthor": "Artist A",
                "musicOriginal": False,
                "playUrl": "https://cdn.example.com/777111.mp3",
            },
        }
        ig_raw = {
            "id": "ig_1",
            "caption": "Morning coffee",
            "timestamp": "2026-12-02T12:00:00.000Z",
            "videoPlayCount": 12000,
            "likesCount": 800,
            "ownerUsername": "creator_ig",
        }
        yt_raw = {
            "id": "yt_1",
            "title": "Desk lamp dupe",
            "channelUsername": "creator_yt",
            "viewCount": 9000,
            "likes": 500,
        }

        tt = normalize_apify_item(tt_raw, "tiktok", niche="skincare", ingested_at="2026-12-10T00:00:00Z")
        ig = normalize_apify_item(ig_raw, "instagram", niche="coffee", ingested_at="2026-12-10T00:00:00Z")
        yt = normalize_apify_item(yt_raw, "youtube", niche="tech", ingested_at="2026-12-10T00:00:00Z")

        self.assertEqual(tt.published_at, "2026-12-01T10:00:00Z")
        self.assertEqual(tt.temporal_confidence, "exact_source_timestamp")
        self.assertEqual(tt.music_id, "777111")
        self.assertEqual(tt.music_url, "https://cdn.example.com/777111.mp3")

        self.assertEqual(ig.published_at, "2026-12-02T12:00:00Z")
        self.assertEqual(ig.music_id, "")  # Unavailable metadata is not fabricated

        self.assertEqual(yt.published_at, "")
        self.assertEqual(yt.temporal_confidence, "unknown")  # Never substitutes ingested_at

        engine = MultimodalFusionEngine()
        prof = engine.process_video(tt)
        self.assertEqual(prof.audio.identity_tier, "platform_sound_id")
        self.assertEqual(prof.audio.platform_sound_id, "tiktok:777111")
        self.assertEqual(prof.audio.music_url, "https://cdn.example.com/777111.mp3")

    def test_original_sound_with_platform_id_participates_in_discovery(self) -> None:
        from research.trend_intelligence.models import VideoRecord
        from research.trend_intelligence.music_intelligence import MusicIntelligence

        ms = MusicIntelligence(reference_now=datetime(2026, 12, 11, tzinfo=timezone.utc))
        for i in range(3):
            ms.add_record(
                VideoRecord(
                    video_id=f"orig_{i}",
                    creator_id=f"c_{i}",
                    platform="tiktok",
                    niche="comedy",
                    published_at=f"2026-12-0{i+5}T00:00:00Z",
                    temporal_confidence="exact_source_timestamp",
                    audio_trend="original sound - creator_0",
                    music_id="orig_999",
                    music_original=True,
                )
            )
        # Generic bucket without music_id must still be excluded
        ms.add_record(
            VideoRecord(
                video_id="gen_1",
                creator_id="c_9",
                platform="tiktok",
                niche="comedy",
                published_at="2026-12-08T00:00:00Z",
                temporal_confidence="exact_source_timestamp",
                audio_trend="Original Audio",
            )
        )

        trends = ms.get_audio_trends(min_videos=3)
        self.assertEqual(len(trends), 1)
        self.assertEqual(trends[0].audio_kind, "original_sound")
        self.assertEqual(trends[0].identity_tier, "platform_sound_id")
        self.assertEqual(trends[0].acceleration_state, "accelerating")
        self.assertGreater(trends[0].adoption_rate_per_1k, 0.0)

    def test_real_pipeline_scripts_preserve_music_and_timestamps(self) -> None:
        import sys
        from pathlib import Path

        pipeline_dir = str(Path(__file__).resolve().parents[2] / "pipeline")
        if pipeline_dir not in sys.path:
            sys.path.insert(0, pipeline_dir)

        from pipeline.export_supabase import SOURCE_FIDELITY_COLS
        from pipeline.merge_data import MASTER_FIELDS
        from pipeline.process_scraped import (
            FIELDS,
            normalize_instagram,
            normalize_tiktok,
            normalize_youtube,
        )

        for col in (
            "published_at",
            "temporal_confidence",
            "music_id",
            "music_author",
            "music_original",
            "music_url",
            "platform_sound_id",
        ):
            self.assertIn(col, FIELDS)
            self.assertIn(col, MASTER_FIELDS)
            self.assertIn(col, SOURCE_FIDELITY_COLS)

        tt_row = normalize_tiktok(
            {
                "id": "tt_real_1",
                "createTimeISO": "2026-12-01T10:00:00.000Z",
                "playCount": 1000,
                "diggCount": 100,
                "authorMeta": {"name": "u1"},
                "musicMeta": {
                    "musicId": "555111",
                    "musicName": "Yacht Club",
                    "musicAuthor": "Artist X",
                    "musicOriginal": False,
                    "playUrl": "https://cdn.example.com/555111.mp3",
                },
            }
        )
        self.assertEqual(tt_row["published_at"], "2026-12-01T10:00:00Z")
        self.assertEqual(tt_row["temporal_confidence"], "exact_source_timestamp")
        self.assertEqual(tt_row["platform_sound_id"], "tiktok:555111")
        self.assertEqual(tt_row["music_url"], "https://cdn.example.com/555111.mp3")

        ig_row = normalize_instagram({"id": "ig_real_1", "timestamp": "2026-12-02T12:00:00.000Z"})
        self.assertEqual(ig_row["published_at"], "2026-12-02T12:00:00Z")
        self.assertEqual(ig_row["music_id"], "")

        yt_row = normalize_youtube({"id": "yt_real_1"})
        self.assertEqual(yt_row["published_at"], "")
        self.assertEqual(yt_row["temporal_confidence"], "unknown")


class TestOfficialProviderAdapters(unittest.TestCase):
    def test_tiktok_instagram_youtube_official_adapters_feed_fusion(self) -> None:
        from research.trend_intelligence.fusion_engine import MultimodalFusionEngine
        from research.trend_intelligence.official_providers import (
            InstagramOfficialAdapter,
            TikTokOfficialAdapter,
            YouTubeOfficialAdapter,
            ingest_official_records,
        )

        tt_rec = TikTokOfficialAdapter().normalize_video(
            {
                "item_id": "tt_off_1",
                "create_time": 1796119200,
                "caption": "Official TT video",
                "video_views": 25000,
                "likes": 1800,
                "share_url": "https://www.tiktok.com/@c/video/tt_off_1",
                "music_info": {
                    "id": "tt_snd_42",
                    "title": "Yacht Club",
                    "author": "Artist Y",
                    "is_original": False,
                    "play_url": "https://music.tiktok.com/tt_snd_42.mp3",
                },
            },
            creator_id="creator_tt_1",
            niche="skincare",
        )
        ig_rec = InstagramOfficialAdapter().normalize_media(
            {
                "id": "1790001",
                "shortcode": "IG_SC_1",
                "timestamp": "2026-12-03T15:00:00+0000",
                "caption": "Official IG reel",
                "plays": 14000,
                "like_count": 900,
                "permalink": "https://www.instagram.com/reel/IG_SC_1/",
            },
            creator_id="creator_ig_1",
            niche="coffee",
        )
        yt_rec = YouTubeOfficialAdapter().normalize_video(
            {
                "id": "yt_off_1",
                "snippet": {
                    "publishedAt": "2026-12-04T08:30:00Z",
                    "channelId": "UC_123",
                    "title": "Official YT Short",
                },
                "statistics": {"viewCount": "31000", "likeCount": "2100"},
            },
            niche="tech",
        )

        self.assertEqual(tt_rec.temporal_confidence, "exact_source_timestamp")
        self.assertEqual(tt_rec.music_id, "tt_snd_42")
        self.assertEqual(tt_rec.transcript, "")

        self.assertEqual(ig_rec.video_id, "IG_SC_1")
        self.assertEqual(ig_rec.temporal_confidence, "exact_source_timestamp")
        self.assertEqual(ig_rec.music_id, "")

        self.assertEqual(yt_rec.video_id, "yt_off_1")
        self.assertEqual(yt_rec.published_at, "2026-12-04T08:30:00Z")
        self.assertEqual(yt_rec.views, 31000)

        engine = MultimodalFusionEngine()
        profiles = ingest_official_records([tt_rec, ig_rec, yt_rec], engine)
        self.assertEqual(len(profiles), 3)
        self.assertEqual(profiles[0].audio.identity_tier, "platform_sound_id")
        self.assertEqual(profiles[0].audio.platform_sound_id, "tiktok:tt_snd_42")
        self.assertEqual(profiles[1].audio.identity_tier, "unresolved")
        self.assertEqual(profiles[2].audio.identity_tier, "unresolved")
