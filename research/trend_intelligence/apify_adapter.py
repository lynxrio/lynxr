"""Source-fidelity Apify normalization adapter for TikTok, Instagram, and YouTube.

Preserves original publication timestamps (published_at) separately from
ingestion/update timestamps (ingested_at), and preserves musicMeta fields
(musicId, musicAuthor, musicOriginal, playUrl/musicUrl) without fabricating
unavailable metadata.
"""

from datetime import datetime, timezone
from typing import Any, Dict, Optional, Tuple

from .models import VideoRecord
from .music_intelligence import extract_music_from_apify_item


def _to_int(val: Any) -> int:
    try:
        return max(0, int(float(val or 0)))
    except (TypeError, ValueError):
        return 0


def _parse_source_timestamp(raw_val: Any) -> Tuple[str, str]:
    """Parse an ISO string or Unix epoch into (iso_utc, temporal_confidence).

    Returns ("", "unknown") when missing or invalid; never substitutes updated_at.
    """
    if raw_val is None or raw_val == "":
        return "", "unknown"
    if isinstance(raw_val, (int, float)):
        try:
            dt = datetime.fromtimestamp(float(raw_val), tz=timezone.utc)
            return dt.isoformat().replace("+00:00", "Z"), "exact_source_timestamp"
        except (OSError, OverflowError, ValueError):
            return "", "unknown"
    text = str(raw_val).strip()
    if not text:
        return "", "unknown"
    try:
        dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z"), "exact_source_timestamp"
    except ValueError:
        return "", "unknown"


def normalize_apify_item(
    item: Dict[str, Any],
    platform: str,
    niche: str = "unknown",
    ingested_at: str = "",
) -> VideoRecord:
    """Normalize a raw Apify scraper item into a source-faithful VideoRecord."""
    plat = platform.strip().lower()
    if plat == "tiktok":
        author = item.get("authorMeta") or {}
        vm = item.get("videoMeta") or {}
        pub_raw = item.get("createTimeISO") or item.get("createTime")
        published_at, t_conf = _parse_source_timestamp(pub_raw)
        music = extract_music_from_apify_item(item)
        audio_trend = (
            music["music_name"]
            if (music["music_original"] is False and music["music_name"])
            else ("Original Audio" if music["music_original"] is True else "")
        )
        return VideoRecord(
            video_id=str(item.get("id") or ""),
            creator_id=str(author.get("name") or author.get("nickName") or ""),
            platform="tiktok",
            niche=niche,
            published_at=published_at,
            temporal_confidence=t_conf,
            ingested_at=ingested_at,
            caption=str(item.get("text") or "").replace("\n", " ").strip(),
            duration_sec=float(vm.get("duration") or 0.0),
            views=_to_int(item.get("playCount")),
            likes=_to_int(item.get("diggCount")),
            saves=_to_int(item.get("collectCount")),
            shares=_to_int(item.get("shareCount")),
            creator_followers=_to_int(author.get("fans")),
            url=str(item.get("webVideoUrl") or ""),
            audio_trend=audio_trend,
            music_id=music["music_id"],
            music_author=music["music_author"],
            music_original=music["music_original"],
            music_url=music["music_url"],
        )

    if plat == "instagram":
        pub_raw = item.get("timestamp") or item.get("takenAt")
        published_at, t_conf = _parse_source_timestamp(pub_raw)
        music_info = item.get("musicInfo") or item.get("audio") or {}
        music_id = str(music_info.get("audio_id") or music_info.get("musicId") or "").strip()
        music_name = str(music_info.get("song_name") or music_info.get("musicName") or "").strip()
        music_author = str(music_info.get("artist_name") or music_info.get("musicAuthor") or "").strip()
        return VideoRecord(
            video_id=str(item.get("id") or item.get("shortCode") or ""),
            creator_id=str(item.get("ownerUsername") or ""),
            platform="instagram",
            niche=niche,
            published_at=published_at,
            temporal_confidence=t_conf,
            ingested_at=ingested_at,
            caption=str(item.get("caption") or "").replace("\n", " ").strip(),
            views=_to_int(item.get("videoPlayCount") or item.get("videoViewCount")),
            likes=_to_int(item.get("likesCount")),
            url=str(item.get("url") or ""),
            audio_trend=music_name,
            music_id=music_id,
            music_author=music_author,
            music_original=None,
            music_url="",
        )

    if plat == "youtube":
        pub_raw = item.get("date") or item.get("uploadDate")
        published_at, t_conf = _parse_source_timestamp(pub_raw)
        return VideoRecord(
            video_id=str(item.get("id") or ""),
            creator_id=str(item.get("channelUsername") or item.get("channelName") or ""),
            platform="youtube",
            niche=niche,
            published_at=published_at,
            temporal_confidence=t_conf,
            ingested_at=ingested_at,
            caption=str(item.get("title") or "").replace("\n", " ").strip(),
            views=_to_int(item.get("viewCount")),
            likes=_to_int(item.get("likes")),
            url=str(item.get("url") or ""),
            audio_trend="",
            music_id="",
            music_author="",
            music_original=None,
            music_url="",
        )

    raise ValueError(f"Unsupported platform: {platform}")
