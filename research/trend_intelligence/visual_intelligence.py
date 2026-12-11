"""System 3: Visual Intelligence.

Independently identifies camera framing, editing patterns, transitions,
before/after sequences, and visual hooks from existing visual_hook, visual_cues,
and onscreen_text without redundant frame processing.
"""

import re
from dataclasses import dataclass
from typing import List, Tuple

from .models import VideoRecord

_VISUAL_PATTERNS: List[Tuple[str, str, re.Pattern[str]]] = [
    (
        "vis_split_before_after",
        "Before/after transformation or split-screen reveal",
        re.compile(r"(before.{0,12}after|split.?screen|transformation|reveal)", re.IGNORECASE),
    ),
    (
        "vis_product_side_by_side",
        "Side-by-side product comparison with price/text overlay",
        re.compile(r"(side.?by.?side|holding.{0,15}product|price.?overlay|comparison)", re.IGNORECASE),
    ),
    (
        "vis_broll_text_overlay",
        "B-roll / lifestyle montage with centered on-screen text hook",
        re.compile(r"(b.?roll|montage|aesthetic|timelapse|pov)", re.IGNORECASE),
    ),
    (
        "vis_screen_receipt_proof",
        "Talking head or screen-recording with chart/receipt/analytics proof",
        re.compile(r"(screenshot|spreadsheet|chart|receipt|analytics|screen.?record)", re.IGNORECASE),
    ),
    (
        "vis_talking_head_direct",
        "Direct-to-camera talking head with jump cuts",
        re.compile(r"(talking.?head|direct.?to.?camera|selfie|close.?up|jump.?cut)", re.IGNORECASE),
    ),
]


@dataclass
class VisualClassification:
    """Output of System 3 (Visual Intelligence) for a single video."""

    video_id: str
    visual_trend_id: str
    format_granularity: str  # "specific_creative_trend", "broad_category", "unresolved"
    visual_description: str
    has_visual_evidence: bool
    confidence: float


_SPECIFIC_VISUAL_IDS = frozenset(
    {"vis_split_before_after", "vis_product_side_by_side", "vis_screen_receipt_proof"}
)


class VisualIntelligence:
    """System 3: Independent visual pattern classifier reusing existing cues."""

    def analyze(self, video: VideoRecord) -> VisualClassification:
        raw = " | ".join(
            p for p in [video.on_screen_text, *video.visual_tags] if p and p.strip()
        )
        if not raw.strip():
            return VisualClassification(
                video_id=video.video_id,
                visual_trend_id="vis_missing",
                format_granularity="unresolved",
                visual_description="No visual cues available",
                has_visual_evidence=False,
                confidence=0.0,
            )

        for vid, desc, pat in _VISUAL_PATTERNS:
            if pat.search(raw):
                granularity = (
                    "specific_creative_trend"
                    if vid in _SPECIFIC_VISUAL_IDS
                    else "broad_category"
                )
                return VisualClassification(
                    video_id=video.video_id,
                    visual_trend_id=vid,
                    format_granularity=granularity,
                    visual_description=desc,
                    has_visual_evidence=True,
                    confidence=0.82,
                )

        return VisualClassification(
            video_id=video.video_id,
            visual_trend_id="vis_other_observed",
            format_granularity="unresolved",
            visual_description="Observed visual cues without recurring template match",
            has_visual_evidence=True,
            confidence=0.50,
        )
