"""Phase 2B/2C: Recent-video retrieval, validation, deduplication, and local snapshot store.

Supports:
  - Official YouTube public Atom/RSS feeds (unauthenticated, zero cost)
  - Official YouTube Data API v3 (when YOUTUBE_API_KEY is configured)
  - Local authorized JSON store with repeated engagement snapshots so
    acceleration is only claimed from >=2 observations.
"""

import json
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional

from .apify_adapter import _parse_source_timestamp
from .live_retrieval import classify_freshness
from .models import VideoRecord
from .official_providers import YouTubeOfficialAdapter

_ATOM_NS = {
    "atom": "http://www.w3.org/2005/Atom",
    "yt": "http://www.youtube.com/xml/schemas/2015",
    "media": "http://search.yahoo.com/mrss/",
}


@dataclass
class EngagementSnapshot:
    """Single time-stamped engagement observation for a video."""

    observed_at: str
    views: Optional[int]
    likes: Optional[int]
    saves: Optional[int]
    shares: Optional[int]


@dataclass
class StoredTrendRecord:
    """Normalized video record with provenance and longitudinal snapshots."""

    record: VideoRecord
    ingested_at: str
    source_provider: str
    snapshots: List[EngagementSnapshot] = field(default_factory=list)


def parse_youtube_atom_feed(
    xml_text: str,
    niche: str = "unknown",
    ingested_at: Optional[str] = None,
) -> List[VideoRecord]:
    """Parse an official YouTube channel Atom feed into VideoRecords."""
    root = ET.fromstring(xml_text)
    now_iso = ingested_at or datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    records: List[VideoRecord] = []
    for entry in root.findall("atom:entry", _ATOM_NS):
        vid_el = entry.find("yt:videoId", _ATOM_NS)
        title_el = entry.find("atom:title", _ATOM_NS)
        pub_el = entry.find("atom:published", _ATOM_NS)
        author_el = entry.find("atom:author/atom:name", _ATOM_NS)
        link_el = entry.find("atom:link", _ATOM_NS)

        vid = (vid_el.text or "").strip() if vid_el is not None else ""
        if not vid:
            continue
        published_at, t_conf = _parse_source_timestamp(
            pub_el.text if pub_el is not None else ""
        )
        href = link_el.attrib.get("href", "") if link_el is not None else ""
        if not href:
            href = f"https://www.youtube.com/watch?v={vid}"

        records.append(
            VideoRecord(
                video_id=vid,
                creator_id=(author_el.text or "").strip() if author_el is not None else "",
                platform="youtube",
                niche=niche,
                published_at=published_at,
                temporal_confidence=t_conf,
                ingested_at=now_iso,
                caption=(title_el.text or "").strip() if title_el is not None else "",
                url=href,
            )
        )
    return records


def fetch_youtube_channel_feed(
    channel_id: str,
    niche: str = "unknown",
    timeout_sec: float = 8.0,
) -> List[VideoRecord]:
    """Fetch official public YouTube Atom feed for a channel_id."""
    url = f"https://www.youtube.com/feeds/videos.xml?channel_id={urllib.parse.quote(channel_id)}"
    req = urllib.request.Request(url, headers={"User-Agent": "LynxrTrendIntel/2.0"})
    with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
        xml_text = resp.read().decode("utf-8")
    return parse_youtube_atom_feed(xml_text, niche=niche)


def fetch_youtube_data_api_recent(
    api_key: str,
    query: str,
    niche: str = "unknown",
    hours: int = 72,
    max_results: int = 10,
    timeout_sec: float = 8.0,
) -> List[VideoRecord]:
    """Fetch recent public YouTube videos via official YouTube Data API v3."""
    if not api_key:
        raise ValueError("YOUTUBE_API_KEY is required for YouTube Data API v3")
    after = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat().replace("+00:00", "Z")
    params = urllib.parse.urlencode(
        {
            "part": "snippet",
            "q": query,
            "type": "video",
            "order": "date",
            "publishedAfter": after,
            "maxResults": max_results,
            "key": api_key,
        }
    )
    req = urllib.request.Request(f"https://www.googleapis.com/youtube/v3/search?{params}")
    with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    adapter = YouTubeOfficialAdapter()
    return [adapter.normalize_video(it, niche=niche) for it in payload.get("items", [])]


def classify_momentum_evidence(
    record: VideoRecord,
    snapshots: List[EngagementSnapshot],
    reference_now: datetime,
) -> str:
    """Distinguish newly_published, rapidly_growing, historically_popular, insufficient_evidence."""
    tier, _, is_live, _ = classify_freshness(
        record.published_at, record.temporal_confidence, reference_now
    )
    valid_snaps = [s for s in snapshots if s.views is not None and s.views > 0]
    if len(valid_snaps) >= 2:
        delta = (valid_snaps[-1].views or 0) - (valid_snaps[0].views or 0)
        if delta > 0 and is_live:
            return "rapidly_growing"
    if not is_live:
        return "historically_popular" if (record.views and record.views >= 10000) else "insufficient_evidence"
    return "newly_published" if tier in {"live_0_24h", "live_24_48h", "live_48_72h"} else "insufficient_evidence"


class LocalTrendStore:
    """Authorized local/staging JSON store for recent records + engagement snapshots."""

    def __init__(self, store_path: Optional[Path] = None) -> None:
        self.store_path = store_path
        self.items: Dict[str, StoredTrendRecord] = {}
        if store_path and store_path.exists():
            self._load()

    def _load(self) -> None:
        assert self.store_path is not None
        raw = json.loads(self.store_path.read_text(encoding="utf-8"))
        for key, val in raw.items():
            rec = VideoRecord(**val["record"])
            snaps = [EngagementSnapshot(**s) for s in val.get("snapshots", [])]
            self.items[key] = StoredTrendRecord(
                record=rec,
                ingested_at=val.get("ingested_at", ""),
                source_provider=val.get("source_provider", "unknown"),
                snapshots=snaps,
            )

    def upsert(
        self,
        record: VideoRecord,
        source_provider: str,
        observed_at: Optional[str] = None,
    ) -> StoredTrendRecord:
        """Deduplicate by (platform, video_id) and append an engagement snapshot."""
        if not record.video_id:
            raise ValueError("Cannot store VideoRecord without video_id")
        key = f"{record.platform}:{record.video_id}"
        obs = observed_at or datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        snap = EngagementSnapshot(
            observed_at=obs,
            views=record.views if record.views > 0 else None,
            likes=record.likes if record.likes > 0 else None,
            saves=record.saves if record.saves > 0 else None,
            shares=record.shares if record.shares > 0 else None,
        )
        if key in self.items:
            existing = self.items[key]
            existing.snapshots.append(snap)
            if record.views > existing.record.views:
                existing.record.views = record.views
                existing.record.likes = record.likes
            return existing

        stored = StoredTrendRecord(
            record=record,
            ingested_at=record.ingested_at or obs,
            source_provider=source_provider,
            snapshots=[snap],
        )
        self.items[key] = stored
        return stored

    def save(self) -> None:
        if not self.store_path:
            return
        self.store_path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            k: {
                "record": asdict(v.record),
                "ingested_at": v.ingested_at,
                "source_provider": v.source_provider,
                "snapshots": [asdict(s) for s in v.snapshots],
            }
            for k, v in self.items.items()
        }
        self.store_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    def get_records(self) -> List[VideoRecord]:
        return [v.record for v in self.items.values()]
