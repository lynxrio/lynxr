"""Evidence-based trend performance and acceleration ranking."""

import math
from datetime import datetime, timezone
from typing import Dict, List, Optional

from .models import RankedTrend, TrendCluster, VideoRecord


def _parse_date(iso_str: str) -> datetime:
    cleaned = iso_str.strip().replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(cleaned)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return datetime(1970, 1, 1, tzinfo=timezone.utc)


def _shannon_entropy_normalized(counts: Dict[str, int]) -> float:
    total = sum(counts.values())
    if total <= 0 or len(counts) <= 1:
        return 0.0
    entropy = 0.0
    for c in counts.values():
        if c > 0:
            p = c / total
            entropy -= p * math.log(p)
    max_entropy = math.log(len(counts))
    return min(1.0, entropy / max_entropy) if max_entropy > 0 else 0.0


class TrendPerformanceRanker:
    """Ranks trend clusters by acceleration, independent adoption, and engagement."""

    def __init__(self, reference_now: Optional[datetime] = None) -> None:
        self.reference_now = reference_now or datetime.now(timezone.utc)

    def rank(
        self,
        clusters: List[TrendCluster],
        videos_by_id: Dict[str, VideoRecord],
    ) -> List[RankedTrend]:
        """Compute evidence-based scores for each cluster and sort descending."""
        ranked: List[RankedTrend] = []
        for cluster in clusters:
            # Prevent publication-time leakage: only include members published <= reference_now
            members = [
                m
                for m in cluster.members
                if _parse_date(m.published_at) <= self.reference_now
            ]
            n = len(members)
            if n == 0:
                continue

            unique_creators = len({m.creator_id for m in members})
            # Independent creator adoption: rewards both breadth and diversity
            diversity_ratio = unique_creators / n
            creator_scale = min(1.0, unique_creators / 5.0)
            independent_creator_score = round(0.5 * diversity_ratio + 0.5 * creator_scale, 4)

            # Acceleration: compare recent 7d vs prior 7d-21d window
            recent_count = 0
            prior_count = 0
            ages_days: List[float] = []
            for m in members:
                age = max(0.0, (self.reference_now - _parse_date(m.published_at)).total_seconds() / 86400.0)
                ages_days.append(age)
                if age <= 7.0:
                    recent_count += 1
                elif age <= 21.0:
                    prior_count += 1

            # Velocity ratio: recent weekly rate vs prior 2-week average weekly rate
            prior_weekly = prior_count / 2.0
            if recent_count == 0:
                acceleration_score = 0.0
            elif prior_weekly == 0:
                acceleration_score = min(1.0, recent_count / 4.0)
            else:
                growth_ratio = recent_count / prior_weekly
                acceleration_score = min(1.0, growth_ratio / 3.0)
            acceleration_score = round(acceleration_score, 4)

            # Relative engagement
            eng_rates: List[float] = []
            missing_metrics = 0
            for m in members:
                v = videos_by_id.get(m.video_id)
                if not v or v.views <= 0:
                    missing_metrics += 1
                    continue
                weighted_actions = v.likes + 2.0 * v.saves + 3.0 * v.shares
                rate = weighted_actions / v.views
                if v.creator_followers > 0:
                    # Normalize slightly for creator size
                    reach_ratio = min(5.0, v.views / max(1000, v.creator_followers))
                    rate = rate * (0.7 + 0.3 * min(1.0, reach_ratio))
                eng_rates.append(min(1.0, rate * 5.0))
            relative_engagement_score = round(
                sum(eng_rates) / len(eng_rates) if eng_rates else 0.0, 4
            )

            # Niche spread
            niche_spread_score = round(_shannon_entropy_normalized(cluster.niches), 4)

            # Recency & saturation
            min_age = min(ages_days) if ages_days else 999.0
            recency_score = round(math.exp(-min_age / 14.0), 4)
            # Saturation penalty if many videos exist but recent 7d activity dropped
            saturation_penalty = 0.0
            if n >= 6 and recent_count <= 1:
                saturation_penalty = 0.25
            elif n >= 10 and acceleration_score < 0.2:
                saturation_penalty = 0.35

            # Confidence & limitations
            limitations: List[str] = []
            if n < 3:
                limitations.append(f"small_sample_size (n={n})")
            if unique_creators < 2:
                limitations.append("single_creator_only")
            if len({m.platform for m in members}) < 2:
                limitations.append("single_platform_sample")
            if recent_count <= 1 and prior_count == 0:
                limitations.append("unreliable_momentum_low_volume")
            if missing_metrics > 0:
                limitations.append(f"missing_engagement_metrics ({missing_metrics}/{n})")

            confidence = round(min(1.0, (n / 6.0) * 0.6 + (unique_creators / 4.0) * 0.4), 4)
            if unique_creators < 2:
                confidence = min(confidence, 0.35)

            overall = (
                0.30 * acceleration_score
                + 0.25 * independent_creator_score
                + 0.20 * relative_engagement_score
                + 0.15 * recency_score
                + 0.10 * niche_spread_score
                - saturation_penalty
            )
            overall = round(max(0.0, min(1.0, overall)), 4)

            ranked.append(
                RankedTrend(
                    cluster_id=cluster.cluster_id,
                    concept_label=cluster.concept_label,
                    scope=cluster.scope,
                    overall_score=overall,
                    acceleration_score=acceleration_score,
                    independent_creator_score=independent_creator_score,
                    relative_engagement_score=relative_engagement_score,
                    niche_spread_score=niche_spread_score,
                    recency_score=recency_score,
                    saturation_penalty=saturation_penalty,
                    confidence=confidence,
                    limitations=limitations,
                    member_count=n,
                    unique_creators=unique_creators,
                    seed_video_id=cluster.seed_video_id,
                )
            )

        ranked.sort(key=lambda r: (-r.overall_score, -r.acceleration_score))
        return ranked
