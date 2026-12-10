"""System 2: Music & Audio Intelligence.

First-class audio discovery subsystem independent of transcript clustering.
Normalizes audio metadata, builds a sound adoption graph, and tracks provenance,
identity confidence, and commercial-use uncertainty.
"""

import hashlib
import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Set


@dataclass
class AudioIdentity:
    """Normalized canonical audio identity for a single video."""

    video_id: str
    canonical_audio_id: str
    track_title: str
    audio_kind: str  # "song", "remix", "original_sound", "voiceover", "spoken_meme", "sfx", "unknown"
    identity_confidence: float
    commercial_use_status: str  # "unknown", "licensed_platform_library", "creator_original"
    source_label: str
    source_url: str = ""


@dataclass
class AudioTrendCandidate:
    """Standalone audio trend from the sound adoption graph."""

    audio_trend_id: str
    track_title: str
    audio_kind: str
    video_count: int
    unique_creators: int
    creator_independence_ratio: float
    niches: Dict[str, int] = field(default_factory=dict)
    platforms: Set[str] = field(default_factory=set)
    earliest_seen: str = ""
    latest_seen: str = ""
    sample_video_ids: List[str] = field(default_factory=list)
    commercial_use_status: str = "unknown"
    uncertainty_notes: List[str] = field(default_factory=list)


_PARENS_ID_RE = re.compile(r"\(\d{5,}\)\s*$")
_REMIX_RE = re.compile(r"\b(remix|sped up|slowed|reverb|edit|mashup|cover)\b", re.IGNORECASE)
_SFX_RE = re.compile(r"\b(hz|frequency|sfx|sound effect|asmr|white noise|rain)\b", re.IGNORECASE)


def normalize_audio_identity(
    video_id: str,
    audio_trend: Optional[str],
    music_id: Optional[str] = None,
    music_author: Optional[str] = None,
    url: str = "",
) -> AudioIdentity:
    """Normalize platform audio metadata into a canonical identity.

    Never infers music identity from song lyrics alone.
    """
    raw = (audio_trend or "").strip()
    if not raw:
        return AudioIdentity(
            video_id=video_id,
            canonical_audio_id="aud_unknown",
            track_title="Unknown Audio",
            audio_kind="unknown",
            identity_confidence=0.0,
            commercial_use_status="unknown",
            source_label="",
            source_url=url,
        )

    low = raw.lower()
    if low in {"original audio", "original sound"} or low.startswith("original sound -"):
        kind = "original_sound"
        conf = 0.70 if music_id else 0.50
        comm = "creator_original" if low.startswith("original sound -") else "unknown"
        norm_title = raw
    elif low == "voiceover":
        kind = "voiceover"
        conf = 0.80
        comm = "creator_original"
        norm_title = "Voiceover"
    elif _SFX_RE.search(raw):
        kind = "sfx"
        conf = 0.75
        comm = "unknown"
        norm_title = _PARENS_ID_RE.sub("", raw).strip()
    elif _REMIX_RE.search(raw):
        kind = "remix"
        conf = 0.80 if music_id else 0.65
        comm = "unknown"
        norm_title = _PARENS_ID_RE.sub("", raw).strip()
    else:
        kind = "song"
        conf = 0.90 if music_id else 0.72
        comm = "unknown"  # Collapsed audio_trend lacks license/rights metadata
        norm_title = _PARENS_ID_RE.sub("", raw).strip()

    key_basis = music_id or f"{kind}:{norm_title.lower()}:{(music_author or '').lower()}"
    digest = hashlib.sha256(key_basis.encode("utf-8")).hexdigest()[:10]
    canonical_id = f"aud_{digest}"

    return AudioIdentity(
        video_id=video_id,
        canonical_audio_id=canonical_id,
        track_title=norm_title,
        audio_kind=kind,
        identity_confidence=conf,
        commercial_use_status=comm,
        source_label=raw,
        source_url=url,
    )


class MusicIntelligence:
    """System 2: Builds a sound adoption graph and surfaces standalone audio trends."""

    def __init__(self) -> None:
        self._groups: Dict[str, List[tuple[AudioIdentity, str, str, str, str]]] = {}

    def add(
        self,
        identity: AudioIdentity,
        creator_id: str,
        niche: str,
        platform: str,
        published_at: str,
    ) -> None:
        """Add an audio observation to the adoption graph."""
        if identity.audio_kind in {"unknown", "original_sound", "voiceover"}:
            return  # Generic buckets are not specific reusable audio trends
        self._groups.setdefault(identity.canonical_audio_id, []).append(
            (identity, creator_id, niche, platform, published_at)
        )

    def get_audio_trends(self, min_videos: int = 3) -> List[AudioTrendCandidate]:
        """Return standalone audio trend candidates sorted by independent creators."""
        candidates: List[AudioTrendCandidate] = []
        for aid, items in self._groups.items():
            if len(items) < min_videos:
                continue
            first = items[0][0]
            creators = {it[1] for it in items}
            niches: Dict[str, int] = {}
            platforms: Set[str] = set()
            dates: List[str] = []
            vids: List[str] = []
            for ident, _, niche, plat, pub in items:
                niches[niche] = niches.get(niche, 0) + 1
                platforms.add(plat)
                if pub:
                    dates.append(pub)
                vids.append(ident.video_id)

            notes: List[str] = []
            if len(platforms) < 2:
                notes.append("single_platform_sample")
            if first.commercial_use_status == "unknown":
                notes.append("commercial_license_unverified")
            if len(creators) < 3:
                notes.append("low_creator_independence")

            candidates.append(
                AudioTrendCandidate(
                    audio_trend_id=aid,
                    track_title=first.track_title,
                    audio_kind=first.audio_kind,
                    video_count=len(items),
                    unique_creators=len(creators),
                    creator_independence_ratio=round(len(creators) / len(items), 4),
                    niches=niches,
                    platforms=platforms,
                    earliest_seen=min(dates) if dates else "",
                    latest_seen=max(dates) if dates else "",
                    sample_video_ids=vids[:10],
                    commercial_use_status=first.commercial_use_status,
                    uncertainty_notes=notes,
                )
            )
        candidates.sort(key=lambda c: (-c.unique_creators, -c.video_count))
        return candidates
