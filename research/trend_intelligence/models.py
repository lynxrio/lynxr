"""Data models for Trend Intelligence V2."""

from dataclasses import dataclass, field
from typing import Dict, List, Optional


@dataclass
class VideoRecord:
    """Normalized short-form video record with provenance."""

    video_id: str
    creator_id: str
    platform: str
    niche: str
    published_at: str  # ISO-8601 date/timestamp
    caption: str = ""
    transcript: str = ""
    on_screen_text: str = ""
    visual_tags: List[str] = field(default_factory=list)
    duration_sec: float = 0.0
    views: int = 0
    likes: int = 0
    saves: int = 0
    shares: int = 0
    creator_followers: int = 0
    url: str = ""
    audio_trend: str = ""
    music_id: str = ""
    music_author: str = ""
    music_original: Optional[bool] = None
    music_url: str = ""
    temporal_confidence: str = "unknown"  # "exact_source_timestamp", "unknown"
    ingested_at: str = ""
    ground_truth_trend: Optional[str] = None  # Used only in offline evaluation


@dataclass
class ConceptExtraction:
    """Specific creative concept extracted from a video."""

    video_id: str
    concept_label: str
    concept_text: str
    hook_phrase: str
    mechanism: str
    visual_cue_summary: str
    is_visually_driven: bool
    confidence: float


@dataclass
class DerivativeMember:
    """A video belonging to a trend cluster with derivative role."""

    video_id: str
    creator_id: str
    niche: str
    platform: str
    published_at: str
    role: str  # "seed", "direct_derivative", "cross_niche_adaptation"
    similarity_to_centroid: float
    similarity_to_seed: float
    url: str = ""


@dataclass
class TrendCluster:
    """Cluster of videos sharing a specific creative concept."""

    cluster_id: str
    concept_label: str
    representative_text: str
    seed_video_id: str
    scope: str  # "niche_trend" or "cross_niche_pattern"
    niches: Dict[str, int] = field(default_factory=dict)
    members: List[DerivativeMember] = field(default_factory=list)
    centroid: Dict[str, float] = field(default_factory=dict)


@dataclass
class RankedTrend:
    """Trend cluster with evidence-based performance & acceleration scores."""

    cluster_id: str
    concept_label: str
    scope: str
    overall_score: float
    acceleration_score: float
    independent_creator_score: float
    relative_engagement_score: float
    niche_spread_score: float
    recency_score: float
    saturation_penalty: float
    confidence: float
    limitations: List[str] = field(default_factory=list)
    member_count: int = 0
    unique_creators: int = 0
    seed_video_id: str = ""


@dataclass
class ModalityEvalResult:
    """Evaluation metrics for a single modality or baseline."""

    name: str
    pairwise_precision: float
    pairwise_recall: float
    pairwise_f1: float
    cluster_purity: float
    latency_ms: float
    estimated_cost_usd: float
    cost_per_useful_discovery_usd: float
    discovered_trends: int
    peak_memory_kb: float = 0.0
    measured_local_cost_usd: float = 0.0
