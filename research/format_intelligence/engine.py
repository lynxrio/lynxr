"""Deterministic, source-separated historical evidence; never a forecast."""

import json
import math
import random
import re
import sqlite3
import statistics as st
from collections import defaultdict
from contextlib import closing
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

from research.quant_lab.comparisons import age_reference
from research.quant_lab.data import canonical, sha
from research.quant_lab.format_signals import load_review

VERSION = "historical-format-intelligence-v1"
LIMITS = [
    "Selected samples; skipped, deleted and unsuccessful inclusion probabilities are unknown.",
    "Counters differ across sources and are never pooled. Exact collection/observation clocks are missing.",
    "Reference ratios use contemporaneous same-handle posts in coarse age bands, not prior baselines.",
    "Published labels are one coder’s global judgments, not timecoded video observations.",
    "Historical sorting is neither predictive accuracy nor evidence of causal format effects.",
]
FIELDS = ("hook_type", "delivery_style", "editing_pace", "cta", "topic")


def finite(v):
    return type(v) in (int, float) and math.isfinite(v) and v >= 0


def tags(row, field):
    value = row.get("annotations", {}).get(field)
    return (
        sorted({x.strip() for x in value.split(",") if x.strip()})
        if isinstance(value, str)
        else []
    )


def load_catalog(data_dir, split):
    source, metadata, allowed, manifest = load_review(Path(data_dir), Path(split))
    # Never call the old all-record catalog loader: it would deserialize sealed labels.
    with closing(
        sqlite3.connect(
            (Path(data_dir) / "catalog.sqlite").resolve().as_uri() + "?mode=ro",
            uri=True,
        )
    ) as db:
        db.execute("PRAGMA query_only=ON")
        bright = [
            json.loads(v[0])
            for v in db.execute(
                "SELECT payload FROM records WHERE json_extract(payload,'$.source_id') = 'brightdata-reels' ORDER BY id"
            )
        ]
    sealed = set(manifest["partitions"]["test_sealed"]["post_ids"])
    if any(r["id"] in sealed for r in allowed + bright):
        raise ValueError("Reserved payload exposure")
    return Catalog(source["sources"], allowed + bright, len(sealed), metadata)


class Catalog:
    def __init__(self, sources, rows, sealed=0, metadata=None):
        self.sources = {s["source_id"]: s for s in sources}
        self.rows, self.sealed, self.metadata = [], sealed, metadata or []
        seen = {}
        post_urls = {}
        for raw in sorted(rows, key=lambda r: (r["source_id"], r["id"])):
            if any(
                raw.get(k) is not None and not finite(raw[k])
                for k in ("views", "likes", "num_comments", "age_calendar_days")
            ):
                raise ValueError("Invalid metric or measurement age")
            if raw["source_id"] not in self.sources:
                raise ValueError("Unknown provenance")
            if raw.get("url"):
                parsed = urlsplit(raw["url"])
                match = re.fullmatch(
                    r"/(?:reel|reels|p)/([A-Za-z0-9_-]+)/?", parsed.path
                )
                if (
                    parsed.scheme != "https"
                    or parsed.hostname not in ("instagram.com", "www.instagram.com")
                    or parsed.username
                    or parsed.password
                    or not match
                ):
                    raise ValueError("Expected an original Instagram post link")
                identity = raw["source_id"], match[1]
                if identity in post_urls and post_urls[identity] != raw["id"]:
                    raise ValueError("Conflicting post URL identity")
                post_urls[identity] = raw["id"]
            key = raw["source_id"], raw["id"]
            if key in seen:
                if canonical(seen[key]) != canonical(raw):
                    raise ValueError("Conflicting duplicate identity")
                continue
            seen[key] = raw
            self.rows.append(raw)
        self.digest = sha(
            canonical(
                {
                    "version": VERSION,
                    "sources": sorted(sources, key=lambda s: s["source_id"]),
                    "rows": self.rows,
                }
            ).encode()
        )

    def source(self, source):
        if source not in self.sources:
            raise ValueError("Select one source; pooled counters are prohibited")
        rights = self.sources[source].get("rights", {})
        if rights.get("withdrawn_at") or rights.get("status") in (
            "denied",
            "withdrawn",
            "revoked",
        ):
            raise ValueError("Research permission withdrawn")
        if rights.get("purpose") not in (
            "local_evaluation_only",
            "licensed_metadata_and_annotations_research",
        ):
            raise ValueError("Research permission unavailable")
        return self.sources[source]

    def query(
        self, source="educational-reels", filters=None, brand=None, order="evidence"
    ):
        provenance = self.source(source)
        filters = filters or {}
        if set(filters) - {
            "topic",
            "hook_type",
            "delivery_style",
            "editing_pace",
            "creator",
            "from",
            "to",
        }:
            raise ValueError("Unsupported filter")
        all_rows = [
            r
            for r in self.rows
            if r["source_id"] == source and r["product_type"] == "clips"
        ]

        def selected(r):
            for field, value in filters.items():
                if not value:
                    continue
                if field in ("from", "to"):
                    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
                        raise ValueError("Expected calendar date")
                    date.fromisoformat(value)
                    published = r.get("published_at")
                    if (
                        not published
                        or (field == "from" and published[:10] < value)
                        or (field == "to" and published[:10] > value)
                    ):
                        return False
                elif field == "creator":
                    if r["creator"] != value:
                        return False
                elif value not in tags(r, field):
                    return False
            return True

        # References use the fixed eligible corpus, not the currently selected winners.
        refs = {
            r["id"]: age_reference(
                r,
                [
                    o
                    for o in all_rows
                    if o.get("counter_definition") == r.get("counter_definition")
                ],
            )
            for r in all_rows
        }
        rows = [r for r in all_rows if selected(r)]
        videos = []
        groups = defaultdict(list)
        for r in rows:
            a = {f: r.get("annotations", {}).get(f) for f in FIELDS}
            ratio = (
                refs[r["id"]]["descriptive_ratio"] if finite(r.get("views")) else None
            )
            video = {
                k: r.get(k)
                for k in (
                    "id",
                    "source_id",
                    "creator",
                    "url",
                    "published_at",
                    "publication_precision",
                    "views",
                    "likes",
                    "num_comments",
                    "duration",
                    "metric_observed_at",
                    "metric_observed_date",
                    "metric_collected_at",
                    "age_calendar_days",
                    "availability",
                    "counter_definition",
                    "source_rows",
                )
            }
            video.update(
                labels=a, reference=refs[r["id"]], historical_baseline_eligible=False
            )
            videos.append(video)
            for hook in tags(r, "hook_type"):
                key = hook, a["delivery_style"], a["editing_pace"]
                groups[key].append((r, ratio))
        candidates = []
        for key, members in sorted(groups.items(), key=lambda p: str(p[0])):
            creators = defaultdict(list)
            for r, ratio in members:
                if ratio is not None:
                    creators[r["creator"]].append(ratio)
            balanced = [st.median(v) for _, v in sorted(creators.items())]
            evidence = len(members) >= 3 and len(creators) >= 2 and all(key)
            seed = int(sha(canonical(key).encode())[:8], 16)
            rng = random.Random(seed)
            draws = (
                sorted(
                    st.median(rng.choices(balanced, k=len(balanced)))
                    for _ in range(1000)
                )
                if len(balanced) >= 5
                else []
            )
            topics = sorted({t for r, _ in members for t in tags(r, "topic")})
            text = " ".join(
                (brand or {}).get(k, "") for k in ("name", "description")
            ).casefold()
            overlap = [
                t
                for t in topics
                if re.search(r"(?<!\w)" + re.escape(t.casefold()) + r"(?!\w)", text)
            ]
            candidate = {
                "id": sha(canonical([source, key]).encode())[:24],
                "source_id": source,
                "name": " · ".join(str(x or "Unknown") for x in key),
                "structure": {
                    "hook": key[0],
                    "delivery": key[1],
                    "pacing": key[2],
                    "ordered_beats": None,
                    "product_entry": None,
                    "reveal": None,
                    "cta_labels": sorted(
                        {t for r, _ in members for t in tags(r, "cta")}
                    ),
                },
                "topics": topics,
                "post_ids": sorted(r["id"] for r, _ in members),
                "posts": len(members),
                "creator_handles": len({r["creator"] for r, _ in members}),
                "reference_creators": len(creators),
                "reference_posts": sum(v is not None for _, v in members),
                "median_creator_reference_ratio": st.median(balanced)
                if balanced
                else None,
                "creator_stability_range": [draws[24], draws[974]] if draws else None,
                "uncertainty": "Fixed-seed creator bootstrap stability range; selected-sample exploratory, not population confidence or significance."
                if draws
                else "Fewer than five reference creators; stability range unavailable.",
                "evidence_status": "descriptive_candidate"
                if evidence
                else "insufficient_evidence",
                "completeness": sum(bool(x) for x in key) / 3,
                "brand_relevance": {
                    "method": "literal_topic_overlap_not_semantic_fit",
                    "matching_topics": overlap,
                    "status": "unassessed" if not brand else "text_overlap_only",
                },
                "repeat_success_validated": False,
                "prediction": None,
                "generation_enabled": False,
                "provenance": {
                    "source": source,
                    "source_sha256": provenance["sha256"],
                    "catalog_sha256": self.digest,
                    "license": provenance["rights"],
                    "annotation_evidence": "published_single_coder_global_labels",
                },
                "preparation_allowed": source == "educational-reels",
                "commercial_serving_approved": False,
            }
            candidates.append(candidate)
        if order not in ("evidence", "breadth", "brand", "weakest"):
            raise ValueError("Unknown ranking")

        def rank(c):
            perf = c["median_creator_reference_ratio"]
            perf = perf if perf is not None else -1
            if order == "weakest" and perf >= 0:
                perf = -perf
            priority = (
                len(c["brand_relevance"]["matching_topics"])
                if order == "brand"
                else c["creator_handles"]
                if order == "breadth"
                else perf
            )
            return (
                c["evidence_status"] != "descriptive_candidate",
                -priority,
                -perf,
                -c["creator_handles"],
                -c["completeness"],
                c["id"],
            )

        candidates.sort(key=rank)
        videos.sort(
            key=lambda r: (
                r["reference"]["descriptive_ratio"] is None,
                (1 if order == "weakest" else -1)
                * (r["reference"]["descriptive_ratio"] or 0),
                r["views"] is None,
                (1 if order == "weakest" else -1) * (r["views"] or 0),
                r["id"],
            )
        )
        for index, c in enumerate(candidates, 1):
            c["rank"] = (
                index if c["evidence_status"] == "descriptive_candidate" else None
            )
        return {
            "version": VERSION,
            "catalog_sha256": self.digest,
            "source": provenance,
            "filters": filters,
            "order": order,
            "ranking_rule": "Eligible first; chosen evidence / creator breadth / literal topic overlap, then creator-balanced median reference, breadth, completeness, stable ID. No blended viral score. Videos use available reference ratios first, then raw observed views in the same direction; missing counters last. Raw low views do not imply relative failure.",
            "coverage": {
                "source_reels": len(all_rows),
                "filtered_reels": len(rows),
                "sealed_annotations": self.sealed,
                "source_non_reels": sum(
                    r["source_id"] == source and r["product_type"] != "clips"
                    for r in self.rows
                ),
                "missing_views": sum(r.get("views") is None for r in rows),
                "zero_views": sum(r.get("views") == 0 for r in rows),
                "unknown_availability": sum(
                    r.get("availability") == "unknown" for r in rows
                ),
                "exact_observation_clocks": sum(
                    r.get("metric_observed_at") is not None for r in rows
                ),
                "unavailable_posts": sum(
                    r.get("availability") in ("deleted", "unavailable") for r in rows
                ),
                "creator_reference_posts": sum(
                    refs[r["id"]]["descriptive_ratio"] is not None for r in rows
                ),
                "prior_historical_baselines": 0,
                "predictive_eligible": 0,
            },
            "facets": {
                f: sorted({t for r in all_rows for t in tags(r, f)}) for f in FIELDS
            },
            "creators": sorted({r["creator"] for r in all_rows}),
            "formats": candidates,
            "videos": videos,
            "limits": LIMITS,
            "commercial_serving_approved": False,
            "media_processing_allowed": False,
        }

    def candidate(self, source, identifier):
        result = self.query(source)
        return next(
            (
                c
                for c in result["formats"]
                if c["id"] == identifier
                and c["evidence_status"] == "descriptive_candidate"
            ),
            None,
        )
