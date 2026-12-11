"""System 4: Multimodal Fusion Engine.

Recombines independent Narrative, Music, and Visual trend classifications
without requiring all three signals or assuming derivative copying from similarity.
Supports substitutable creator recommendations.
"""

from dataclasses import dataclass, field
from typing import Dict, List, Optional

from .models import VideoRecord
from .music_intelligence import AudioIdentity, MusicIntelligence, normalize_audio_identity
from .narrative_intelligence import NarrativeClassification, NarrativeIntelligence
from .visual_intelligence import VisualClassification, VisualIntelligence


@dataclass
class FusedVideoProfile:
    """Independent per-video links to Narrative, Audio, and Visual identities."""

    video_id: str
    narrative_trend_id: str
    audio_trend_id: str
    audio_kind: str
    visual_trend_id: str
    narrative: NarrativeClassification
    audio: AudioIdentity
    visual: VisualClassification


@dataclass
class FusionCombination:
    """Recurring combination of independent component trend IDs."""

    combination_key: str
    narrative_trend_id: str
    audio_trend_id: str
    visual_trend_id: str
    modality_mode: str  # "tri_modal", "bi_modal", "audio_only", "narrative_only", "visual_only"
    video_count: int
    unique_creators: int
    sample_video_ids: List[str] = field(default_factory=list)
    substitutable_recommendation: str = ""


class MultimodalFusionEngine:
    """System 4: Combines Systems 1, 2, and 3 into independent + fused signals."""

    def __init__(self) -> None:
        self.narrative_sys = NarrativeIntelligence()
        self.music_sys = MusicIntelligence()
        self.visual_sys = VisualIntelligence()
        self.profiles: List[FusedVideoProfile] = []

    def process_video(
        self,
        video: VideoRecord,
        audio_trend: Optional[str] = None,
        music_id: Optional[str] = None,
        music_author: Optional[str] = None,
    ) -> FusedVideoProfile:
        nar = self.narrative_sys.analyze(video)
        aud = normalize_audio_identity(
            video.video_id,
            audio_trend=audio_trend or video.audio_trend,
            platform=video.platform,
            music_id=music_id or video.music_id,
            music_author=music_author or video.music_author,
            music_original=video.music_original,
            music_url=video.music_url,
            url=video.url,
        )
        self.music_sys.add(
            aud,
            creator_id=video.creator_id,
            niche=video.niche,
            platform=video.platform,
            published_at=video.published_at,
            temporal_confidence=video.temporal_confidence,
        )
        vis = self.visual_sys.analyze(video)

        profile = FusedVideoProfile(
            video_id=video.video_id,
            narrative_trend_id=nar.narrative_trend_id,
            audio_trend_id=aud.canonical_audio_id,
            audio_kind=aud.audio_kind,
            visual_trend_id=vis.visual_trend_id,
            narrative=nar,
            audio=aud,
            visual=vis,
        )
        self.profiles.append(profile)
        return profile

    def summarize_combinations(
        self,
        videos_by_id: Dict[str, VideoRecord],
        min_videos: int = 2,
    ) -> List[FusionCombination]:
        """Identify recurring component combinations and standalone single-signal trends."""
        buckets: Dict[str, List[FusedVideoProfile]] = {}
        for p in self.profiles:
            has_n = p.narrative_trend_id not in {"nar_unassigned", "nar_emerging"}
            has_a = p.audio_kind not in {"unknown", "original_sound", "voiceover"}
            has_v = p.visual_trend_id not in {"vis_missing", "vis_other_observed"}
            if not (has_n or has_a or has_v):
                continue

            n_key = p.narrative_trend_id if has_n else "-"
            a_key = p.audio_trend_id if has_a else "-"
            v_key = p.visual_trend_id if has_v else "-"
            key = f"{n_key}|{a_key}|{v_key}"
            buckets.setdefault(key, []).append(p)

        results: List[FusionCombination] = []
        for key, items in buckets.items():
            if len(items) < min_videos:
                continue
            n_key, a_key, v_key = key.split("|")
            active = sum(1 for x in (n_key, a_key, v_key) if x != "-")
            if active == 3:
                mode = "tri_modal"
            elif active == 2:
                mode = "bi_modal"
            elif a_key != "-":
                mode = "audio_only"
            elif n_key != "-":
                mode = "narrative_only"
            else:
                mode = "visual_only"

            creators = {
                videos_by_id[it.video_id].creator_id
                for it in items
                if it.video_id in videos_by_id
            }
            rec = _build_substitution_recommendation(n_key, a_key, v_key, items[0].audio.track_title)
            results.append(
                FusionCombination(
                    combination_key=key,
                    narrative_trend_id=n_key,
                    audio_trend_id=a_key,
                    visual_trend_id=v_key,
                    modality_mode=mode,
                    video_count=len(items),
                    unique_creators=len(creators),
                    sample_video_ids=[it.video_id for it in items[:10]],
                    substitutable_recommendation=rec,
                )
            )
        results.sort(key=lambda r: (-r.unique_creators, -r.video_count))
        return results


def _build_substitution_recommendation(
    n_key: str, a_key: str, v_key: str, track_title: str
) -> str:
    parts = []
    if n_key != "-":
        parts.append(f"narrative={n_key}")
    if a_key != "-":
        parts.append(f"audio='{track_title}' (swappable with licensed/original audio if commercial rights unknown)")
    if v_key != "-":
        parts.append(f"visual={v_key} (adaptable to creator's own setting)")
    return "; ".join(parts)
