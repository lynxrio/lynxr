"""Offline boundary tests plus an explicitly enabled real-catalog test."""

import copy
import json
import os
import tempfile
import unittest
from pathlib import Path

from research.format_intelligence.engine import Catalog, load_catalog
from research.format_intelligence.workspace import Workspace

SOURCE = {
    "source_id": "educational-reels",
    "sha256": "unit-test",
    "rights": {"purpose": "licensed_metadata_and_annotations_research"},
}


def row(i, creator="a", views=100, hook="Question", age=2):
    return {
        "id": str(i),
        "source_id": SOURCE["source_id"],
        "creator": creator,
        "product_type": "clips",
        "views": views,
        "published_at": "2026-01-01",
        "availability": "unknown",
        "age_calendar_days": age,
        "annotations": {
            "hook_type": hook,
            "delivery_style": "Spoken",
            "editing_pace": "Slow",
            "topic": "Science",
        },
    }


class EngineTests(unittest.TestCase):
    def catalog(self):
        return Catalog(
            [SOURCE],
            [
                row(c + str(i), creator=c, views=100 if i % 2 else 200)
                for c in ("a", "b")
                for i in range(6)
            ],
        )

    def test_deterministic_order_and_input_not_mutated(self):
        c = self.catalog()
        original = copy.deepcopy(c.rows)
        self.assertEqual(c.query(), c.query())
        self.assertEqual(c.rows, original)
        reverse = Catalog([SOURCE], list(reversed(c.rows)))
        self.assertEqual(c.query(), reverse.query())

    def test_creator_reference_uses_other_posts_not_self_or_filter(self):
        c = self.catalog()
        a = c.query()["videos"][0]
        self.assertEqual(a["reference"]["other_posts"], 5)
        self.assertFalse(a["historical_baseline_eligible"])
        self.assertEqual(
            c.query(filters={"creator": "a"})["videos"][0]["reference"], a["reference"]
        )

    def test_missing_age_prevents_normalization_and_insufficient_evidence(self):
        c = Catalog([SOURCE], [row(i, age=None) for i in range(6)])
        self.assertTrue(
            all(
                v["reference"]["descriptive_ratio"] is None for v in c.query()["videos"]
            )
        )
        self.assertTrue(all(f["rank"] is None for f in c.query()["formats"]))

    def test_null_zero_unavailable_and_missingness_preserved(self):
        c = Catalog([SOURCE], [row("null", views=None), row("zero", views=0)])
        r = c.query()
        self.assertEqual(r["coverage"]["missing_views"], 1)
        self.assertEqual(r["coverage"]["zero_views"], 1)
        self.assertEqual(r["coverage"]["unknown_availability"], 2)

    def test_no_source_pooling_or_unknown_permission(self):
        c = self.catalog()
        with self.assertRaises(ValueError):
            c.query("all")
        denied = copy.deepcopy(SOURCE)
        denied["rights"]["status"] = "withdrawn"
        with self.assertRaises(ValueError):
            Catalog([denied], c.rows).query()

    def test_duplicates_and_conflicts(self):
        a = row("one")
        self.assertEqual(len(Catalog([SOURCE], [a, a]).rows), 1)
        with self.assertRaises(ValueError):
            Catalog([SOURCE], [a, {**a, "creator": "other"}])
        with self.assertRaises(ValueError):
            Catalog([SOURCE], [row("invalid", views=-1)])

    def test_brand_overlap_is_separate_and_no_prediction(self):
        r = self.catalog().query(
            brand={"name": "Science", "description": ""}, order="brand"
        )
        f = r["formats"][0]
        self.assertEqual(f["brand_relevance"]["matching_topics"], ["Science"])
        self.assertIsNone(f["prediction"])
        self.assertFalse(f["commercial_serving_approved"])
        self.assertFalse(f["generation_enabled"])
        self.assertIsNone(f["creator_stability_range"])

    def test_private_preparation_owner_brand_and_unknown_source_beats(self):
        c = self.catalog()
        candidate = c.query()["formats"][0]
        req = {
            "candidate_id": candidate["id"],
            "brand_id": "brand-a",
            "acknowledged": True,
            "script": {
                "hook": "What changes?",
                "cta": "Check the details.",
                "beats": [
                    {"say": "My authored words.", "do": "My own footage.", "seconds": 5}
                ],
            },
        }
        with tempfile.TemporaryDirectory() as d:
            w = Workspace(Path(d) / "private.sqlite")
            brands = [
                {"id": "brand-a", "name": "My brand", "description": "Verified details"}
            ]
            p = w.save("owner-a", req, c, brands)
            self.assertEqual(w.list("owner-b"), [])
            self.assertEqual(len(w.list("owner-a")), 1)
            self.assertIsNone(p["provenance"]["source_beats"])
            self.assertEqual(p["provider_calls"], 0)
            self.assertEqual(p["adaptation"]["adaptation"]["beats"][0]["t"], "0-5s")
            with self.assertRaises(ValueError):
                w.save("owner-b", req, c, [])

    def test_low_absolute_views_are_browsable_without_relative_failure_claim(self):
        c = Catalog(
            [SOURCE], [row("a", views=100), row("b", views=0), row("c", views=None)]
        )
        r = c.query(order="weakest")
        self.assertEqual([v["views"] for v in r["videos"]], [0, 100, None])
        self.assertTrue(
            all(v["reference"]["descriptive_ratio"] is None for v in r["videos"])
        )

    def test_alias_post_urls_and_unsafe_links_rejected(self):
        a = {**row("one"), "url": "https://www.instagram.com/reel/Original/"}
        with self.assertRaises(ValueError):
            Catalog([SOURCE], [a, {**a, "id": "alias"}])
        with self.assertRaises(ValueError):
            Catalog([SOURCE], [{**a, "url": "javascript:alert(1)"}])

    def test_changed_counter_definitions_are_not_compared(self):
        c = self.catalog()
        c.rows[0]["counter_definition"] = "new play counter"
        self.assertIsNone(
            next(v for v in c.query()["videos"] if v["id"] == c.rows[0]["id"])[
                "reference"
            ]["descriptive_ratio"]
        )

    def test_deleted_and_unavailable_rows_retained_not_silently_dropped(self):
        rows = [
            {**row("gone", views=None), "availability": "deleted"},
            {**row("hidden", views=None), "availability": "unavailable"},
            row("zero", views=0),
        ]
        c = Catalog([SOURCE], rows)
        r = c.query()
        self.assertEqual(r["coverage"]["filtered_reels"], 3)
        self.assertEqual(r["coverage"]["unavailable_posts"], 2)
        self.assertEqual(r["coverage"]["predictive_eligible"], 0)

    def test_low_reference_sort_and_publication_filter_are_not_backtesting(self):
        c = self.catalog()
        r = c.query(order="weakest")
        ratios = [v["reference"]["descriptive_ratio"] for v in r["videos"]]
        self.assertEqual(ratios, sorted(ratios))
        with self.assertRaises(ValueError):
            c.query(filters={"cutoff": "2025-01-04"})

    @unittest.skipUnless(
        os.environ.get("LYNXR_REAL_CATALOG") == "1",
        "requires authorized local real catalog",
    )
    def test_actual_sources_reserved_exclusion_and_reproducible_ranking(self):
        root = Path("/Users/sadius/Documents/ChatGPT")
        split_path = root / "Lynxr-Structure-Validation-Data/creator-split-v1.json"
        split = json.loads(split_path.read_text())
        sealed = set(split["partitions"]["test_sealed"]["post_ids"])
        c = load_catalog(root / "Lynxr-Quant-Terminal-Data", split_path)
        self.assertEqual(len(sealed), 63)
        self.assertFalse(sealed & {r["id"] for r in c.rows})
        a, b = c.query(), c.query("brightdata-reels")
        self.assertEqual(a["coverage"]["filtered_reels"], 237)
        self.assertEqual(b["coverage"]["filtered_reels"], 983)
        self.assertEqual(a, c.query())
        self.assertEqual(len([v for v in a["formats"] if v["rank"]]), 22)
        self.assertEqual(a["coverage"]["creator_reference_posts"], 178)
        self.assertEqual(b["coverage"]["creator_reference_posts"], 0)
        self.assertEqual(b["coverage"]["zero_views"], 4)
        self.assertFalse(any(v["generation_enabled"] for v in a["formats"]))


if __name__ == "__main__":
    unittest.main()
