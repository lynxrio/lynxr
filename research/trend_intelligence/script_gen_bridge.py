"""Bridge between Live Trend Retrieval and Lynxr's script-generation prompt.

Implements a controlled A/B experiment feature flag:
  - baseline ("A_baseline"): standard script generation without trend context
  - trend_informed ("B_trend_informed"): injects freshness-verified trend/format
    evidence into the USER message (never mutating ADAPT_SYSTEM prompt cache).
"""

import time
from dataclasses import dataclass, field
from datetime import datetime
from typing import List, Optional

from .live_retrieval import BrandContext, LiveTrendRetriever, TrendRecommendationPackage
from .models import VideoRecord


@dataclass
class ScriptGenerationContext:
    """Prompt enrichment and experiment telemetry for one script generation."""

    experiment_arm: str  # "A_baseline" or "B_trend_informed"
    prompt_block: str
    recommendation: Optional[TrendRecommendationPackage]
    citation_video_ids: List[str] = field(default_factory=list)
    latency_ms: float = 0.0
    estimated_extra_tokens: int = 0


def format_trend_prompt_block(pkg: TrendRecommendationPackage) -> str:
    """Format a TrendRecommendationPackage into a safe USER-message prompt block."""
    if not pkg.citations and pkg.recommended_concept == "no_specific_concept":
        return ""

    freshness_label = (
        "LIVE TREND EVIDENCE (published <= 72h UTC)"
        if pkg.is_current_trend
        else "HISTORICAL BASELINE ONLY (> 72h or unknown timestamp — DO NOT present as a current trend)"
    )
    cites = ", ".join(
        f"{c.video_id} ({c.platform}, {c.freshness_tier}, {c.published_at or 'unknown_ts'})"
        for c in pkg.citations[:4]
    )
    lines = [
        "=== TREND & FORMAT INTELLIGENCE ===",
        f"Status: {freshness_label}",
        f"Recommended concept: {pkg.recommended_concept}",
        f"Observed hook structure: {pkg.hook_structure}",
        f"Narrative format: {pkg.narrative_format}",
        f"Visual / pacing evidence: {pkg.visual_pacing_evidence}",
        f"Baseline comparison: {pkg.baseline_comparison}",
        f"Brand adaptation: {pkg.brand_adaptation_requirements}",
        f"Sources: {cites or 'none'}",
        f"Confidence: {pkg.confidence} | Uncertainty: {', '.join(pkg.uncertainty_notes)}",
        "Rule: Never copy source scripts verbatim and never invent metrics, transcripts, or dates.",
    ]
    return "\n".join(lines)


def build_generation_context(
    brand: BrandContext,
    records: List[VideoRecord],
    mode: str = "baseline",
    reference_now: Optional[datetime] = None,
    min_live_evidence: int = 2,
) -> ScriptGenerationContext:
    """Build A/B experiment context for baseline vs trend_informed script generation."""
    t0 = time.perf_counter()
    norm_mode = (mode or "baseline").strip().lower()
    if norm_mode not in {"trend_informed", "b", "1", "on", "true"}:
        return ScriptGenerationContext(
            experiment_arm="A_baseline",
            prompt_block="",
            recommendation=None,
            citation_video_ids=[],
            latency_ms=round((time.perf_counter() - t0) * 1000.0, 2),
            estimated_extra_tokens=0,
        )

    retriever = LiveTrendRetriever(reference_now=reference_now)
    pkg = retriever.recommend(brand, records, min_live_evidence=min_live_evidence)
    block = format_trend_prompt_block(pkg)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    est_tokens = max(0, len(block) // 4)
    return ScriptGenerationContext(
        experiment_arm="B_trend_informed",
        prompt_block=block,
        recommendation=pkg,
        citation_video_ids=[c.video_id for c in pkg.citations],
        latency_ms=elapsed_ms,
        estimated_extra_tokens=est_tokens,
    )
