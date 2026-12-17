"""Read-only real-record audit and exploratory creator contrasts. No service imports."""

import argparse
import itertools
import json
import math
import random
import sqlite3
import statistics as stats
from collections import Counter, defaultdict
from contextlib import closing
from pathlib import Path

from .comparisons import age_band
from .data import SHA256, canonical, sha
from .educational import WORKBOOK_SHA

VERSION = "format-signals-v1"
SPLIT_SHA = "00da6202fdf3e400de0d30b2f707858bffd55bc757464888e29f6729f1981dbc"
# Published codebook family; fixed before outcomes. Not selected by estimated effects.
CANDIDATES = [("hook_type", s) for s in ("Fact", "Joke", "None", "Other", "Problem", "Question", "Story", "Surprise", "Visual")]
CANDIDATES += [("editing_pace", s) for s in ("Fast", "Medium", "Slow")]
CANDIDATES += [("cta", s) for s in ("Follow", "Comment", "Link")]
UNOBSERVED = ("opening_promise", "spoken_hook", "visual_hook", "time_to_first_payoff_s", "narrative_arc",
              "curiosity_gap_structure", "beat_timing", "cut_frequency", "camera_structure", "payoff",
              "product_integration", "cta_position", "audience", "repetition", "novelty")


def projection(row, source):
    a = row.get("annotations", {})
    fields = {k: None for k in UNOBSERVED}
    fields.update({"hook_mechanism": a.get("hook_type"), "information_density": a.get("information_density"),
                   "delivery_style": a.get("delivery_style"), "pacing_judgment": a.get("editing_pace"),
                   "on_screen_text_presence": a.get("text_overlays"), "cta_category": a.get("cta"),
                   "topic": a.get("topic"), "niche": "educational source sampling frame"})
    return {"version": "observed-format-v1", "post_id": row["id"], "creator_handle": row["creator"],
            "fields": fields, "confidence": None, "annotation_quality": "one nonblinded coder; independent reliability unknown",
            "provenance": {"source_id": row["source_id"], "sha256": source["sha256"], "attribution": source["attribution"],
                           "permission": source["rights"], "source_rows": row["source_rows"],
                           "evidence_type": "licensed_published_annotations_not_our_video_observations"},
            "limits": "Global labels are not timecoded evidence. Visual hook, cut rate, spoken text and measured retention remain unknown."}


def labels(row, field):
    if field == "id_hash_placebo":
        return {"positive" if int(sha(("m013-placebo:" + row["id"]).encode())[:8], 16) % 2 else "negative"}
    if field == "creator_constant":
        return {row["creator"]}
    value = row.get("annotations", {}).get(field)
    return {s.strip() for s in value.split(",") if s.strip()} if isinstance(value, str) else None


def contrasts(rows, field, label, *, matching="age", cap=None):
    groups = defaultdict(lambda: ([], []))
    for r in rows:
        tags = labels(r, field)
        v = r.get("views")
        if tags is None or type(v) not in (int, float) or not math.isfinite(v) or v < 0:
            continue
        band = age_band(r)
        if matching != "creator" and band is None:
            continue
        month = (r.get("published_at") or "")[:7]
        if matching == "age_month" and not month:
            continue
        key = (r["creator"], band if matching != "creator" else "all", month if matching == "age_month" else "all")
        groups[key][label in tags].append(math.log1p(min(v, cap) if cap is not None else v))
    creator_effects = defaultdict(list)
    for (creator, _age, _month), (absent, present) in sorted(groups.items()):
        if len(absent) >= 2 and len(present) >= 2:
            creator_effects[creator].append(stats.median(present) - stats.median(absent))
    return {c: stats.mean(values) for c, values in sorted(creator_effects.items())}


def estimate(effects, seed):
    values = list(effects.values())
    center = stats.median(values) if values else None
    result = {"informative_creators": len(values), "median_log1p_contrast": center,
              "mean_log1p_contrast": stats.mean(values) if values else None,
              "approx_percent_shift_in_views_plus_one": 100 * math.expm1(center) if center is not None else None,
              "interval_95": None, "reference_p": None, "status": "insufficient_creator_breadth"}
    if len(values) < 5:
        return result
    rng = random.Random(seed)
    draws = sorted(stats.median(rng.choices(values, k=len(values))) for _ in range(1000))
    # Exact creator sign-flip reference distribution; selected-sample symmetry
    # assumption only, not randomization/causality. At most 16 development creators.
    null = [abs(stats.mean(v * s for v, s in zip(values, signs)))
            for signs in itertools.product((-1, 1), repeat=len(values))]
    result.update(status="exploratory_descriptive", interval_95=[draws[24], draws[974]],
                  reference_p=sum(x >= abs(stats.mean(values)) for x in null) / len(null))
    return result


def adjust_bh(results):
    ordered = sorted((r["reference_p"], i) for i, r in enumerate(results) if r["reference_p"] is not None)
    running = 1.0
    for rank in range(len(ordered), 0, -1):
        p, i = ordered[rank - 1]
        running = min(running, p * len(ordered) / rank)
        results[i]["family_q"] = running
    for r in results:
        r.setdefault("family_q", None)


def baseline(rows):
    views = sorted(r["views"] for r in rows if r.get("views") is not None)
    cap = views[math.ceil(.95 * len(views)) - 1] if views else None
    results = []
    for i, (field, label) in enumerate(CANDIDATES):
        effects = contrasts(rows, field, label)
        e = estimate(effects, 13000 + i)
        sensitivity = {}
        for m in ("creator", "age_month"):
            matched = contrasts(rows, field, label, matching=m)
            sensitivity[m] = {"informative_creators": len(matched),
                              "median_log1p_contrast": stats.median(matched.values()) if matched else None}
        e.update(field=field, label=label, annotated_posts=sum(labels(r, field) is not None for r in rows),
                 positive_posts=sum(label in (labels(r, field) or set()) for r in rows),
                 positive_creators=len({r["creator"] for r in rows if label in (labels(r, field) or set())}),
                 sensitivity=sensitivity,
                 outlier_capped_log_contrast=estimate(contrasts(rows, field, label, cap=cap), 13000 + i)["median_log1p_contrast"])
        results.append(e)
    adjust_bh(results)
    placebo = estimate(contrasts(rows, "id_hash_placebo", "positive"), 13999)
    constant = contrasts(rows, "creator_constant", rows[0]["creator"] if rows else "constant")
    return {"method": "within_creator_calendar_age_stratum_median_log1p_contrast_v1",
            "rows": len(rows), "creators": len({r["creator"] for r in rows}), "candidates": results,
            "controls": {"fixed_id_hash_placebo": placebo, "creator_constant_informative_creators": len(constant),
                         "format_ablation": {"contrast": 0, "interpretation": "no format contrast by construction; no forecast scored"}},
            "uncertainty": "1000 fixed-seed creator bootstrap medians; exact creator sign-flip mean-contrast reference p; BH over estimable prespecified family",
            "limits": ["Exploratory selected-sample association; symmetry/exchangeability unverified; intervals are not population or causal coverage.",
                       "Same-handle references, coarse ages, rounded counters; no verified exposure or audience-at-publication adjustment.",
                       "Platform/niche constant in this source; topics, publication cohorts and distribution can still confound.",
                       "No independent format-instance identity or near-duplicate media fingerprint; no held-out predictive improvement.",
                       "No hierarchical model fitted: few informative creators, missing exact ages/exposure and no qualifying future targets."]}


def predictive_gate(metadata):
    checks = {"exact_metric_observation": "metric_observed_at", "source_collection": "metric_collected_at",
              "native_post_identity": "post_id", "feature_available_at": "feature_available_at",
              "independent_prediction_frozen_at": "prediction_frozen_at"}
    counts = {name: sum(bool(r.get(key)) for r in metadata) for name, key in checks.items()}
    return {"status": "NOT EVALUABLE", "qualifying_predictions": 0, "coverage": counts,
            "rank_correlation": None, "top_k_hit_enrichment": None, "precision": None, "recall": None,
            "calibration": None, "baseline_improvement_interval": None,
            "reason": "No independently frozen prediction receipt or joined genuinely future outcome supplied. Date-only/current counters cannot establish point-in-time eligibility.",
            "future_requirements": ["Current scoped creator permission and native IDs", "Exact publication, observation, collection and availability clocks",
                                    "Freeze candidate/version/brand/features before future outcome collection", "Known counter definition and 48h target age/tolerance",
                                    "All eligible panel posts and failed/deleted attempts; fixed creator/duplicate exclusions", "Creator-baseline and popularity forecasts frozen at the same cutoff"]}


def load_review(data_dir, split_path):
    split = json.loads(Path(split_path).read_text())
    if sha(canonical(split).encode()) != SPLIT_SHA or split["source_workbook_sha256"] != WORKBOOK_SHA:
        raise ValueError("Use the unchanged Mission 007 frozen manifest")
    partitions = split["partitions"]
    ids = [set(v["post_ids"]) for v in partitions.values()]
    creators = [set(v["creators"]) for v in partitions.values()]
    if any(a & b for a, b in itertools.combinations(ids, 2)) or any(a & b for a, b in itertools.combinations(creators, 2)):
        raise ValueError("Creator/post overlap")
    raw = {"brightdata-reels": ("brightdata-reels.csv", SHA256), "educational-reels": ("educational-reels.xlsx", WORKBOOK_SHA)}
    for filename, digest in raw.values():
        if sha((data_dir / "sources" / filename).read_bytes()) != digest:
            raise ValueError("Original source digest changed")
    with closing(sqlite3.connect((data_dir / "catalog.sqlite").resolve().as_uri() + "?mode=ro", uri=True)) as db:
        db.execute("PRAGMA query_only=ON")
        sources = json.loads(db.execute("SELECT payload FROM source").fetchone()[0])
        # Metadata inventory explicitly excludes annotations, captions and engagement values.
        keys = ("id", "source_id", "creator", "post_id", "published_at", "publication_precision", "metric_observed_at",
                "metric_observed_date", "metric_collected_at", "availability", "product_type")
        selected = ",".join("json_extract(payload,'$." + k + "')" for k in keys)
        presence = ("views", "likes", "num_comments", "video_play_count", "duration", "followers")
        selected += "," + ",".join("json_extract(payload,'$." + k + "') IS NOT NULL" for k in presence)
        metadata = [dict(zip((*keys, *("has_" + k for k in presence)), r))
                    for r in db.execute("SELECT " + selected + " FROM records ORDER BY id")]
        training = partitions["train"]
        development = partitions["development"]
        allowed_ids = set(training["post_ids"] + development["post_ids"])
        allowed_creators = set(training["creators"] + development["creators"])
        query = "SELECT payload FROM records WHERE id IN (" + ",".join("?" for _ in allowed_ids) + ") AND json_extract(payload,'$.creator') IN (" + ",".join("?" for _ in allowed_creators) + ") ORDER BY id"
        rows = [json.loads(r[0]) for r in db.execute(query, (*sorted(allowed_ids), *sorted(allowed_creators)))]
        if {r["id"] for r in rows} != allowed_ids or any(r["source_id"] != "educational-reels" for r in rows):
            raise ValueError("Manifest/catalog mismatch")
    return sources, metadata, rows, split


def review(data_dir, split_path):
    source, metadata, rows, split = load_review(Path(data_dir), split_path)
    sources = source.get("sources", [source])
    educational = next(s for s in sources if s["source_id"] == "educational-reels")
    inventory = []
    for s in sources:
        selected = [r for r in metadata if r["source_id"] == s["source_id"]]
        reels = [r for r in selected if r["product_type"] == "clips"]
        inventory.append({"source": s, "records": len(selected), "creator_handles": len({r["creator"] for r in selected}),
                          "reels": len(reels), "reel_creator_handles": len({r["creator"] for r in reels}),
                          "independent_creator_identities_verified": False,
                          "native_post_ids": sum(r["post_id"] is not None for r in selected),
                          "unique_post_keys": len({r["id"] for r in selected}), "independent_format_instances": None,
                          "missingness": {k: sum(r[k] is None for r in selected) for k in ("published_at", "metric_observed_at", "metric_observed_date", "metric_collected_at")},
                          "publication_precision": dict(Counter(r["publication_precision"] for r in selected)),
                          "availability": dict(Counter(r["availability"] for r in selected)),
                          "repeat_metric_measurements": 0, "retention_impressions_exposure": "not observed",
                          "field_presence_only": {k: sum(r["has_" + k] for r in selected)
                                                  for k in ("views", "likes", "num_comments", "video_play_count", "duration", "followers")},
                          "sampling": s.get("listing_frame"), "survivorship": "Skipped/private/deleted inclusion probabilities and counts unavailable"})
    fields = sorted({k for r in rows for k in r["annotations"]})
    coverage = {f: {"known": sum(r["annotations"].get(f) is not None for r in rows),
                    "labels": dict(sorted(Counter(str(r["annotations"][f]) for r in rows if r["annotations"].get(f) is not None).items()))}
                for f in fields}
    analyses = baseline(rows)
    recommendations = [{"version": "format-recommendation-review-v1", "id": "published-hook:" + c["label"],
                        "status": "exploratory", "structure": {"hook_category": c["label"], "ordered_beats": None},
                        "brand_fit": None, "support_posts": c["positive_posts"], "creator_handles": c["positive_creators"],
                        "historical_outperformance": c, "cross_creator_repeatability": "NOT VALIDATED",
                        "recent_adoption_momentum": None, "predictive_effectiveness": None,
                        "permission": {"reference": educational["repository"], "license": educational["rights"]["license"],
                                       "scope": "metadata_annotation_research", "media_reuse": False, "generation_eligible": False},
                        "limits": "Not a complete observed format; independent units and brand fit unknown. No ranking, guaranteed reach or copying source dialogue."}
                       for c in analyses["candidates"] if c["field"] == "hook_type"]
    result = {"version": VERSION, "evidence_type": "real_licensed_annotation_selected_sample_analysis",
              "inventory": inventory, "source_workbook_sha256": WORKBOOK_SHA, "split_sha256": SPLIT_SHA,
              "scope": {"analyzed_posts": len(rows), "analyzed_creators": len({r["creator"] for r in rows}),
                        "sealed_posts": len(split["partitions"]["test_sealed"]["post_ids"]),
                        "heldout_payloads_read": 0, "heldout_labels_scored": 0, "prior_exposure": split["prior_exposure"]},
              "annotation_coverage": coverage, "baseline": analyses, "prediction_test": predictive_gate(metadata),
              "outcome_coverage_analyzed_only": {"views": sum(r["views"] is not None for r in rows),
                                                "zero_views": sum(r["views"] == 0 for r in rows),
                                                "below_1000_views": sum(r["views"] is not None and r["views"] < 1000 for r in rows),
                                                "definition": "Author-recorded displayed views, possibly rounded; not reach, impressions or retention",
                                                "age_days_range": [min(r["age_calendar_days"] for r in rows), max(r["age_calendar_days"] for r in rows)],
                                                "publication_range": [min(r["published_at"] for r in rows), max(r["published_at"] for r in rows)],
                                                "coding_date_range": [min(r["metric_observed_date"] for r in rows), max(r["metric_observed_date"] for r in rows)]},
              "format_projections": [projection(r, educational) for r in rows], "recommendation_review": recommendations,
              "adoption": {"publication_counts": dict(sorted(Counter(r["published_at"][:7] for r in rows).items())),
                           "observed_momentum": None, "reason": "Retrospectively sampled dates are not repeated observation of adoption"},
              "freshness": "Fixed downloaded source snapshots; source-specific clocks in inventory; no live refresh",
              "paired_extraction_outputs": 0, "generated_scripts_evaluated": 0}
    result["result_sha256"] = sha(canonical(result).encode())
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data-dir", type=Path, required=True)
    p.add_argument("--split", type=Path, required=True, help="Existing creator-split-v1.json; cannot unseal or resplit")
    a = p.parse_args()
    print(json.dumps(review(a.data_dir, a.split), ensure_ascii=False, sort_keys=True, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
