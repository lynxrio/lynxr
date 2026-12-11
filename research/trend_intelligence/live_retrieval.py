"""Freshness-aware live trend retrieval and historical fallback.

Enforces strict UTC publication-timestamp freshness windows:
  - 0-24h: highest priority (live_0_24h)
  - 24-48h: secondary priority (live_24_48h)
  - 48-72h: fallback (live_48_72h)
  - >72h or unknown timestamp: historical_baseline (never labeled a current trend)
"""

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple

from .fusion_engine import MultimodalFusionEngine
from .models import VideoRecord


def classify_freshness(
    published_at: str,
    temporal_confidence: str,
    reference_now: datetime,
) -> Tuple[str, float, bool, Optional[float]]:
    """Return (freshness_tier, priority_weight, is_current_trend, age_hours).

    Never uses updated_at/ingested_at as a substitute for published_at.
    """
    if temporal_confidence == "unknown" or not (published_at or "").strip():
        return "historical_baseline", 0.10, False, None

    cleaned = published_at.strip().replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(cleaned)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        dt_utc = dt.astimezone(timezone.utc)
    except ValueError:
        return "historical_baseline", 0.10, False, None

    ref_utc = (
        reference_now.astimezone(timezone.utc)
        if reference_now.tzinfo
        else reference_now.replace(tzinfo=timezone.utc)
    )
    age_hours = (ref_utc - dt_utc).total_seconds() / 3600.0
    if age_hours < 0:
        # Future-dated / clock-skewed timestamp: never treat as verified live trend
        return "historical_baseline", 0.10, False, round(age_hours, 2)
    if age_hours <= 24.0:
        return "live_0_24h", 1.00, True, round(age_hours, 2)
    if age_hours <= 48.0:
        return "live_24_48h", 0.78, True, round(age_hours, 2)
    if age_hours <= 72.0:
        return "live_48_72h", 0.52, True, round(age_hours, 2)
    return "historical_baseline", 0.15, False, round(age_hours, 2)


@dataclass
class BrandContext:
    """Brand & creator targeting context for retrieval."""

    brand_name: str
    niche: str
    audience: str = ""
    platform: str = ""
    objective: str = ""


@dataclass
class SourceCitation:
    """Provenance citation for a retrieved trend example (no copyrighted full scripts)."""

    video_id: str
    platform: str
    creator_id: str
    niche: str
    published_at: str
    freshness_tier: str
    age_hours: Optional[float]
    url: str = ""


@dataclass
class TrendRecommendationPackage:
    """Structured recommendation handed to script generation."""

    mode: str  # "live_trend" or "historical_fallback"
    is_current_trend: bool
    broadened_niche: bool
    insufficient_recent_evidence: bool
    recommended_concept: str
    hook_structure: str
    narrative_format: str
    visual_pacing_evidence: str
    brand_adaptation_requirements: str
    baseline_comparison: str
    confidence: float
    freshness_counts: Dict[str, int] = field(default_factory=dict)
    citations: List[SourceCitation] = field(default_factory=list)
    uncertainty_notes: List[str] = field(default_factory=list)


def _median(vals: List[float]) -> Optional[float]:
    if not vals:
        return None
    s = sorted(vals)
    mid = len(s) // 2
    return s[mid] if len(s) % 2 == 1 else (s[mid - 1] + s[mid]) / 2.0


class LiveTrendRetriever:
    """Retrieves <=72h trend evidence with 0-24/24-48/48-72h priority and historical fallback."""

    def __init__(self, reference_now: Optional[datetime] = None) -> None:
        self.reference_now = reference_now or datetime.now(timezone.utc)

    def recommend(
        self,
        brand: BrandContext,
        records: List[VideoRecord],
        min_live_evidence: int = 2,
    ) -> TrendRecommendationPackage:
        counts = {
            "live_0_24h": 0,
            "live_24_48h": 0,
            "live_48_72h": 0,
            "historical_baseline": 0,
        }
        live_records: List[Tuple[VideoRecord, str, float, Optional[float]]] = []
        historical_records: List[Tuple[VideoRecord, str, float, Optional[float]]] = []

        for rec in records:
            tier, weight, is_live, age_h = classify_freshness(
                rec.published_at, rec.temporal_confidence, self.reference_now
            )
            counts[tier] += 1
            if is_live:
                live_records.append((rec, tier, weight, age_h))
            else:
                historical_records.append((rec, tier, weight, age_h))

        # Filter live pool by platform & niche first
        def _matches_platform(r: VideoRecord) -> bool:
            return not brand.platform or r.platform.lower() == brand.platform.lower()

        def _matches_niche(r: VideoRecord) -> bool:
            return not brand.niche or r.niche.lower() == brand.niche.lower()

        niche_live = [
            item for item in live_records if _matches_platform(item[0]) and _matches_niche(item[0])
        ]
        broadened = False
        insufficient_recent = False

        if len(niche_live) >= min_live_evidence:
            selected = niche_live
            mode = "live_trend"
            is_current = True
        else:
            platform_live = [item for item in live_records if _matches_platform(item[0])]
            if len(platform_live) >= min_live_evidence:
                selected = platform_live
                broadened = True
                mode = "live_trend"
                is_current = True
            else:
                # Cold start: fall back to historical baseline, NEVER disguising as current trend
                insufficient_recent = True
                mode = "historical_fallback"
                is_current = False
                hist_niche = [
                    item
                    for item in historical_records
                    if _matches_platform(item[0]) and _matches_niche(item[0])
                ]
                selected = hist_niche if hist_niche else historical_records

        # Sort by freshness weight descending, then views (keeping missing views separate)
        selected.sort(key=lambda it: (-it[2], -(it[0].views if it[0].views is not None else -1)))

        engine = MultimodalFusionEngine()
        profiles = [engine.process_video(item[0]) for item in selected]
        by_id = {item[0].video_id: item[0] for item in selected}
        combos = engine.summarize_combinations(by_id, min_videos=1)

        # Pick strongest specific narrative or visual signal
        top_profile = profiles[0] if profiles else None
        top_combo = combos[0] if combos else None

        concept = (
            top_profile.narrative.concept.concept_label
            if top_profile and top_profile.narrative.is_narrative_eligible
            else (top_combo.combination_key if top_combo else "no_specific_concept")
        )
        hook = (
            top_profile.narrative.concept.hook_phrase[:120]
            if top_profile and top_profile.narrative.concept.hook_phrase
            else "No observed spoken hook"
        )
        nar_fmt = top_profile.narrative.narrative_trend_id if top_profile else "nar_unassigned"
        vis_fmt = (
            f"{top_profile.visual.visual_trend_id} ({top_profile.visual.visual_description})"
            if top_profile and top_profile.visual.has_visual_evidence
            else "No visual cues observed"
        )

        # Cohort baseline comparison (distinguish missing views == None or 0 from valid >0)
        hist_views = [
            float(it[0].views) for it in historical_records if it[0].views and it[0].views > 0
        ]
        sel_views = [
            float(it[0].views) for it in selected if it[0].views and it[0].views > 0
        ]
        hist_med = _median(hist_views)
        sel_med = _median(sel_views)
        if hist_med is not None and sel_med is not None:
            baseline_cmp = f"selected_median_views={int(sel_med)} vs historical_cohort_median={int(hist_med)}"
        elif sel_med is not None:
            baseline_cmp = f"selected_median_views={int(sel_med)} (historical cohort baseline unavailable)"
        else:
            baseline_cmp = "performance_metrics_unavailable (missing or unmeasured views)"

        notes: List[str] = []
        if broadened:
            notes.append("niche_broadened_due_to_low_recent_volume")
        if insufficient_recent:
            notes.append("insufficient_recent_72h_evidence_using_historical_fallback")
        if not sel_views:
            notes.append("missing_performance_metrics")
        notes.append("single_point_views_only_no_growth_rate_inferred")

        citations = [
            SourceCitation(
                video_id=rec.video_id,
                platform=rec.platform,
                creator_id=rec.creator_id,
                niche=rec.niche,
                published_at=rec.published_at,
                freshness_tier=tier,
                age_hours=age_h,
                url=rec.url,
            )
            for rec, tier, _, age_h in selected[:5]
        ]

        conf = 0.0
        if selected:
            base_conf = min(1.0, len(selected) / 5.0)
            conf = round(base_conf * (0.85 if is_current else 0.45), 4)

        return TrendRecommendationPackage(
            mode=mode,
            is_current_trend=is_current,
            broadened_niche=broadened,
            insufficient_recent_evidence=insufficient_recent,
            recommended_concept=concept,
            hook_structure=hook,
            narrative_format=nar_fmt,
            visual_pacing_evidence=vis_fmt,
            brand_adaptation_requirements=f"Adapt for {brand.brand_name} ({brand.niche}); objective={brand.objective or 'unspecified'}; do not copy source script verbatim.",
            baseline_comparison=baseline_cmp,
            confidence=conf,
            freshness_counts=counts,
            citations=citations,
            uncertainty_notes=notes,
        )
