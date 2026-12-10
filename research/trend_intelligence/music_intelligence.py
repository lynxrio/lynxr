"""System 2: Music & Audio Intelligence.

First-class audio discovery subsystem independent of transcript clustering.
Uses platform-scoped sound IDs as primary identifiers when available, treats
title/artist matching as provisional, and tracks chronological adoption,
acceleration, provenance, and licensing uncertainty.
"""

import hashlib
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Dict, List, Optional, Set

from .models import VideoRecord


@dataclass
class AudioIdentity:
    """Normalized audio identity for a single video."""

    video_id: str
    canonical_audio_id: str
    identity_tier: str  # "platform_sound_id", "provisional_title", "unresolved"
    platform_sound_id: str  # "{platform}:{music_id}" when available, else ""
    track_title: str
    music_author: str
    music_original: Optional[bool]
    music_url: str
    audio_kind: str  # "reused_song", "specific_remix", "original_sound", "voiceover", "sfx", "unknown"
    identity_confidence: float
    commercial_use_status: str  # Always "unknown" unless explicit rights metadata exists
    source_label: str
    source_url: str = ""


@dataclass
class AudioTrendCandidate:
    """Standalone audio trend from the chronological sound adoption graph."""

    audio_trend_id: str
    identity_tier: str
    track_title: str
    audio_kind: str
    video_count: int
    unique_creators: int
    creator_independence_ratio: float
    recent_window_count: int
    prior_window_count: int
    acceleration_state: str  # "unavailable", "insufficient_sample", "declining", "stable", "accelerating"
    acceleration_score: float
    adoption_rate_per_1k: float
    niche_penetration: float
    niches: Dict[str, int] = field(default_factory=dict)
    platforms: Set[str] = field(default_factory=set)
    earliest_seen: str = ""
    latest_seen: str = ""
    sample_video_ids: List[str] = field(default_factory=list)
    commercial_use_status: str = "unknown"
    uncertainty_notes: List[str] = field(default_factory=list)


_PARENS_ID_RE = re.compile(r"\(\d{5,}\)\s*$")
_REMIX_RE = re.compile(r"\b(remix|sped up|slowed|reverb|edit|mashup|cover|flipped)\b", re.IGNORECASE)
_SFX_RE = re.compile(r"\b(hz|frequency|sfx|sound effect|asmr|white noise|rain)\b", re.IGNORECASE)


def _parse_iso(ts: str) -> Optional[datetime]:
    cleaned = (ts or "").strip().replace("Z", "+00:00")
    if not cleaned:
        return None
    try:
        dt = datetime.fromisoformat(cleaned)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def normalize_audio_identity(
    video_id: str,
    audio_trend: Optional[str],
    platform: str = "unknown",
    music_id: Optional[str] = None,
    music_author: Optional[str] = None,
    music_original: Optional[bool] = None,
    music_url: Optional[str] = None,
    url: str = "",
) -> AudioIdentity:
    """Normalize audio metadata into a platform-scoped or provisional identity.

    Never infers music identity from song lyrics alone, and never infers
    commercial licensing or ownership from platform labels.
    """
    raw = (audio_trend or "").strip()
    mid = (music_id or "").strip()
    mauth = (music_author or "").strip()
    murl = (music_url or "").strip()
    plat = (platform or "unknown").strip().lower()

    if not raw and not mid:
        return AudioIdentity(
            video_id=video_id,
            canonical_audio_id="aud_unresolved",
            identity_tier="unresolved",
            platform_sound_id="",
            track_title="Unknown Audio",
            music_author=mauth,
            music_original=music_original,
            music_url=murl,
            audio_kind="unknown",
            identity_confidence=0.0,
            commercial_use_status="unknown",
            source_label="",
            source_url=url,
        )

    low = raw.lower()
    if music_original is True or low in {"original audio", "original sound"} or low.startswith("original sound -"):
        kind = "original_sound"
        norm_title = raw or "Original Sound"
    elif low == "voiceover":
        kind = "voiceover"
        norm_title = "Voiceover"
    elif _SFX_RE.search(raw):
        kind = "sfx"
        norm_title = _PARENS_ID_RE.sub("", raw).strip()
    elif _REMIX_RE.search(raw):
        kind = "specific_remix"
        norm_title = _PARENS_ID_RE.sub("", raw).strip()
    else:
        kind = "reused_song"
        norm_title = _PARENS_ID_RE.sub("", raw).strip() or f"Sound {mid}"

    if mid:
        platform_sound_id = f"{plat}:{mid}"
        digest = hashlib.sha256(platform_sound_id.encode("utf-8")).hexdigest()[:12]
        canonical_id = f"aud_{plat}_{digest}"
        tier = "platform_sound_id"
        conf = 0.95
    else:
        platform_sound_id = ""
        key_basis = f"{plat}:{kind}:{norm_title.lower()}:{mauth.lower()}"
        digest = hashlib.sha256(key_basis.encode("utf-8")).hexdigest()[:12]
        canonical_id = f"aud_prov_{digest}"
        tier = "provisional_title"
        conf = 0.62 if mauth else 0.50

    return AudioIdentity(
        video_id=video_id,
        canonical_audio_id=canonical_id,
        identity_tier=tier,
        platform_sound_id=platform_sound_id,
        track_title=norm_title,
        music_author=mauth,
        music_original=music_original,
        music_url=murl,
        audio_kind=kind,
        identity_confidence=conf,
        commercial_use_status="unknown",
        source_label=raw,
        source_url=url,
    )


def extract_music_from_apify_item(item: dict) -> dict:
    """Backward-compatible extractor preserving musicId, musicAuthor, musicOriginal, musicUrl."""
    mm = item.get("musicMeta") or {}
    return {
        "music_id": str(mm.get("musicId") or "").strip(),
        "music_name": str(mm.get("musicName") or "").strip(),
        "music_author": str(mm.get("musicAuthor") or "").strip(),
        "music_original": bool(mm["musicOriginal"]) if "musicOriginal" in mm else None,
        "music_url": str(mm.get("playUrl") or mm.get("musicUrl") or "").strip(),
    }


class MusicIntelligence:
    """System 2: Chronological sound adoption graph with acceleration scoring."""

    def __init__(self, reference_now: Optional[datetime] = None) -> None:
        self.reference_now = reference_now or datetime.now(timezone.utc)
        self._groups: Dict[str, List[tuple[AudioIdentity, str, str, str, str, str]]] = {}
        self._seen_videos: Set[str] = set()
        self._eligible_total = 0

    def add_record(self, video: VideoRecord) -> AudioIdentity:
        """Normalize and ingest a VideoRecord idempotently."""
        ident = normalize_audio_identity(
            video.video_id,
            audio_trend=video.audio_trend,
            platform=video.platform,
            music_id=video.music_id,
            music_author=video.music_author,
            music_original=video.music_original,
            music_url=video.music_url,
            url=video.url,
        )
        self.add(
            ident,
            video.creator_id,
            video.niche,
            video.platform,
            video.published_at,
            temporal_confidence=video.temporal_confidence,
        )
        return ident

    def add(
        self,
        identity: AudioIdentity,
        creator_id: str,
        niche: str,
        platform: str,
        published_at: str,
        temporal_confidence: str = "exact_source_timestamp",
    ) -> None:
        """Add an audio observation idempotently.

        Allows original_sound and voiceover with platform_sound_id to participate;
        excludes only unidentifiable generic buckets.
        """
        if identity.video_id in self._seen_videos:
            return
        self._seen_videos.add(identity.video_id)
        self._eligible_total += 1
        if identity.audio_kind == "unknown":
            return
        if identity.audio_kind in {"original_sound", "voiceover"} and identity.identity_tier != "platform_sound_id":
            return
        self._groups.setdefault(identity.canonical_audio_id, []).append(
            (identity, creator_id, niche, platform, published_at, temporal_confidence)
        )

    def get_audio_trends(self, min_videos: int = 3) -> List[AudioTrendCandidate]:
        """Return standalone audio trend candidates scored by chronological acceleration."""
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
            recent_w = 0
            prior_w = 0
            valid_ts_count = 0
            for ident, _, niche, plat, pub, t_conf in items:
                niches[niche] = niches.get(niche, 0) + 1
                platforms.add(plat)
                dt = _parse_iso(pub) if t_conf != "unknown" else None
                if dt and dt <= self.reference_now:
                    valid_ts_count += 1
                    dates.append(pub)
                    age_days = (self.reference_now - dt).total_seconds() / 86400.0
                    if age_days <= 30.0:
                        recent_w += 1
                    elif age_days <= 90.0:
                        prior_w += 1
                vids.append(ident.video_id)

            prior_rate = prior_w / 2.0
            if valid_ts_count == 0:
                accel_state = "unavailable"
                accel = 0.0
            elif valid_ts_count < 3:
                accel_state = "insufficient_sample"
                accel = 0.0
            elif recent_w == 0 and prior_w > 0:
                accel_state = "declining"
                accel = 0.0
            elif prior_rate == 0:
                accel = min(1.0, recent_w / 4.0)
                accel_state = "accelerating" if recent_w >= 2 else "insufficient_sample"
            else:
                ratio = recent_w / prior_rate
                accel = min(1.0, ratio / 3.0)
                if ratio >= 1.35:
                    accel_state = "accelerating"
                elif ratio <= 0.65:
                    accel_state = "declining"
                else:
                    accel_state = "stable"

            adoption_per_1k = round((len(items) / max(1, self._eligible_total)) * 1000.0, 2)
            niche_pen = round(min(1.0, len(niches) / 5.0), 4)
            notes: List[str] = []
            if first.identity_tier == "provisional_title":
                notes.append("provisional_title_match_only")
            if len(platforms) < 2:
                notes.append("single_platform_sample")
            if accel_state in {"unavailable", "insufficient_sample", "declining"}:
                notes.append(f"acceleration_{accel_state}")
            notes.append("commercial_license_unverified")

            candidates.append(
                AudioTrendCandidate(
                    audio_trend_id=aid,
                    identity_tier=first.identity_tier,
                    track_title=first.track_title,
                    audio_kind=first.audio_kind,
                    video_count=len(items),
                    unique_creators=len(creators),
                    creator_independence_ratio=round(len(creators) / len(items), 4),
                    recent_window_count=recent_w,
                    prior_window_count=prior_w,
                    acceleration_state=accel_state,
                    acceleration_score=round(accel, 4),
                    adoption_rate_per_1k=adoption_per_1k,
                    niche_penetration=niche_pen,
                    niches=niches,
                    platforms=platforms,
                    earliest_seen=min(dates) if dates else "",
                    latest_seen=max(dates) if dates else "",
                    sample_video_ids=vids[:10],
                    commercial_use_status=first.commercial_use_status,
                    uncertainty_notes=notes,
                )
            )
        candidates.sort(key=lambda c: (-c.acceleration_score, -c.unique_creators, -c.video_count))
        return candidates
