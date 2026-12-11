"""System 1: Narrative Intelligence.

Separates genuine spoken hooks and narrative structures from song lyrics,
background music, and sound effects before narrative concept clustering.
"""

import re
from dataclasses import dataclass
from typing import List, Tuple

from .concept_extractor import extract_concept
from .models import ConceptExtraction, VideoRecord

_LYRIC_OR_NOISE_PATTERNS: List[Tuple[str, re.Pattern[str]]] = [
    (
        "audio_tag_marker",
        re.compile(r"\[(?:music|singing|applause|laughter|sfx)\]", re.IGNORECASE),
    ),
    (
        "song_lyric_cadence",
        re.compile(
            r"\b(?:my heart is full of|like flowers from a tomb|la la la|ooh yeah|baby i|every night i cry)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "repetitive_chorus",
        re.compile(r"\b(\w+(?:\s+\w+){1,4})\b(?:[\s,]+\1\b){2,}", re.IGNORECASE),
    ),
]


@dataclass
class NarrativeClassification:
    """Output of System 1 (Narrative Intelligence) for a single video."""

    video_id: str
    speech_kind: str  # "genuine_speech", "song_lyrics_suspected", "sfx_or_music", "silent"
    is_narrative_eligible: bool
    narrative_trend_id: str
    concept: ConceptExtraction
    confidence: float


def classify_speech_kind(video: VideoRecord) -> Tuple[str, float]:
    """Separate genuine spoken narrative from song lyrics, SFX, or silence."""
    text = (video.transcript or "").strip()
    words = text.split()
    if len(words) < 5:
        return "silent", 0.95

    for reason, pat in _LYRIC_OR_NOISE_PATTERNS:
        if pat.search(text):
            kind = "sfx_or_music" if reason == "audio_tag_marker" else "song_lyrics_suspected"
            return kind, 0.85

    # Poetic/lyric heuristic: high line-break or capitalized-mid-sentence density without punctuation
    cap_words = sum(1 for w in words[1:] if w[:1].isupper() and w.lower() not in {"i", "i'm", "i've", "pov:"})
    if len(words) >= 10 and (cap_words / len(words)) > 0.28 and "." not in text:
        return "song_lyrics_suspected", 0.72

    return "genuine_speech", 0.85


class NarrativeIntelligence:
    """System 1: Extracts narrative-only concepts, filtering out lyric contamination."""

    def analyze(self, video: VideoRecord) -> NarrativeClassification:
        speech_kind, conf = classify_speech_kind(video)
        eligible = speech_kind == "genuine_speech"
        concept = extract_concept(video, mode="transcript")
        nar_id = (
            f"nar_{concept.concept_label}"
            if eligible and concept.concept_label != "emerging_specific_concept"
            else ("nar_unassigned" if not eligible else "nar_emerging")
        )
        return NarrativeClassification(
            video_id=video.video_id,
            speech_kind=speech_kind,
            is_narrative_eligible=eligible,
            narrative_trend_id=nar_id,
            concept=concept,
            confidence=conf,
        )
