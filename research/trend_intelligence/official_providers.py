"""Official API provider adapters for TikTok, Meta/Instagram, and YouTube Data API v3.

Each adapter normalizes official API payloads into source-faithful VideoRecords
without fabricating unavailable fields (e.g., transcripts or music IDs) and
feeds them into the 3-system + Multimodal Fusion pipeline.
"""

from typing import Any, Dict, Iterable, List

from .apify_adapter import _parse_source_timestamp, _to_int
from .fusion_engine import FusedVideoProfile, MultimodalFusionEngine
from .models import VideoRecord


class TikTokOfficialAdapter:
    """Adapter for TikTok Business / Discovery API payloads."""

    provider_name = "tiktok_business_api"

    def normalize_video(
        self,
        item: Dict[str, Any],
        creator_id: str = "",
        niche: str = "unknown",
    ) -> VideoRecord:
        pub_raw = item.get("create_time") or item.get("createTimeISO")
        published_at, t_conf = _parse_source_timestamp(pub_raw)
        music = item.get("music_info") or item.get("musicMeta") or {}
        music_id = str(music.get("id") or music.get("musicId") or "").strip()
        music_name = str(music.get("title") or music.get("musicName") or "").strip()
        music_author = str(music.get("author") or music.get("musicAuthor") or "").strip()
        music_original = (
            bool(music["is_original"])
            if "is_original" in music
            else (bool(music["musicOriginal"]) if "musicOriginal" in music else None)
        )
        music_url = str(music.get("play_url") or music.get("playUrl") or "").strip()

        return VideoRecord(
            video_id=str(item.get("item_id") or item.get("id") or ""),
            creator_id=creator_id or str(item.get("creator_id") or item.get("author_id") or ""),
            platform="tiktok",
            niche=niche,
            published_at=published_at,
            temporal_confidence=t_conf,
            caption=str(item.get("caption") or item.get("video_description") or "").strip(),
            transcript="",  # TikTok Business API does not return transcripts
            views=_to_int(item.get("video_views") or item.get("playCount")),
            likes=_to_int(item.get("likes") or item.get("diggCount")),
            shares=_to_int(item.get("shares") or item.get("shareCount")),
            url=str(item.get("share_url") or item.get("embed_link") or ""),
            audio_trend=music_name,
            music_id=music_id,
            music_author=music_author,
            music_original=music_original,
            music_url=music_url,
        )


class InstagramOfficialAdapter:
    """Adapter for Meta Instagram Graph API v25.0 media payloads."""

    provider_name = "instagram_graph_api_v25"

    def normalize_media(
        self,
        item: Dict[str, Any],
        creator_id: str = "",
        niche: str = "unknown",
    ) -> VideoRecord:
        published_at, t_conf = _parse_source_timestamp(item.get("timestamp"))
        audio = item.get("audio_metadata") or {}
        music_id = str(audio.get("audio_id") or "").strip()
        music_name = str(audio.get("title") or "").strip()
        music_author = str(audio.get("artist") or "").strip()

        return VideoRecord(
            video_id=str(item.get("shortcode") or item.get("id") or ""),
            creator_id=creator_id or str(item.get("username") or ""),
            platform="instagram",
            niche=niche,
            published_at=published_at,
            temporal_confidence=t_conf,
            caption=str(item.get("caption") or "").strip(),
            transcript="",  # Instagram Graph API does not return spoken transcripts
            views=_to_int(item.get("plays") or item.get("reach")),
            likes=_to_int(item.get("like_count")),
            shares=_to_int(item.get("shares")),
            url=str(item.get("permalink") or ""),
            audio_trend=music_name,
            music_id=music_id,
            music_author=music_author,
            music_original=None,
            music_url="",
        )


class YouTubeOfficialAdapter:
    """Adapter for YouTube Data API v3 videos/search list items."""

    provider_name = "youtube_data_api_v3"

    def normalize_video(
        self,
        item: Dict[str, Any],
        niche: str = "unknown",
    ) -> VideoRecord:
        snippet = item.get("snippet") or {}
        stats = item.get("statistics") or {}
        raw_id = item.get("id")
        video_id = (
            str(raw_id.get("videoId") or "")
            if isinstance(raw_id, dict)
            else str(raw_id or "")
        )
        published_at, t_conf = _parse_source_timestamp(snippet.get("publishedAt"))

        return VideoRecord(
            video_id=video_id,
            creator_id=str(snippet.get("channelId") or snippet.get("channelTitle") or ""),
            platform="youtube",
            niche=niche,
            published_at=published_at,
            temporal_confidence=t_conf,
            caption=str(snippet.get("title") or "").strip(),
            transcript="",  # YouTube Data API v3 does not include transcripts inline
            views=_to_int(stats.get("viewCount")),
            likes=_to_int(stats.get("likeCount")),
            url=f"https://www.youtube.com/watch?v={video_id}" if video_id else "",
            audio_trend="",  # YouTube Data API v3 does not expose TikTok-style sound IDs
            music_id="",
            music_author="",
            music_original=None,
            music_url="",
        )


def ingest_official_records(
    records: Iterable[VideoRecord],
    engine: MultimodalFusionEngine,
) -> List[FusedVideoProfile]:
    """Feed official provider VideoRecords into the 3-system + Fusion engine."""
    return [engine.process_video(rec) for rec in records]
