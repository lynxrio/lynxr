"""Specific creative concept extraction from transcripts and visual cues."""

import re
from typing import Dict, List, Tuple

from .models import ConceptExtraction, VideoRecord

# Specific creative concept patterns (not generic "question hook" or "fast pacing")
_CONCEPT_PATTERNS: List[Tuple[str, str, re.Pattern[str]]] = [
    (
        "price_anchor_under_x",
        "Price-anchor reveal comparing expensive option vs budget alternative",
        re.compile(
            r"(stop paying|instead of \$\d+|for under \$\d+|costs? \$\d+|dupe for|fraction of the price)",
            re.IGNORECASE,
        ),
    ),
    (
        "unpopular_opinion_receipts",
        "Contrarian claim backed by concrete numbers or receipts",
        re.compile(
            r"(unpopular opinion|nobody talks about|hot take|here are the receipts|the data shows|i tracked \d+)",
            re.IGNORECASE,
        ),
    ),
    (
        "pov_client_objection",
        "POV roleplay handling a specific client or customer objection",
        re.compile(
            r"(pov:|when a client says|customer asked me|when they say it's too expensive|client objection)",
            re.IGNORECASE,
        ),
    ),
    (
        "blind_side_by_side_test",
        "Blind or side-by-side comparison test with a clear winner reveal",
        re.compile(
            r"(blind test|side by side|put them head to head|which one wins|can you tell the difference)",
            re.IGNORECASE,
        ),
    ),
    (
        "three_step_myth_bust",
        "Targeted myth-busting with specific counter-evidence",
        re.compile(
            r"(biggest lie|stop believing|myth about|everyone gets this wrong|ruining your)",
            re.IGNORECASE,
        ),
    ),
    (
        "silent_visual_transformation",
        "Silent or minimal-speech before/after visual transformation",
        re.compile(
            r"(before and after|watch the transformation|wait for the reveal|no talking|asmr)",
            re.IGNORECASE,
        ),
    ),
]

_STOPWORDS = frozenset(
    {
        "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for",
        "of", "with", "by", "from", "is", "are", "was", "were", "be", "been",
        "this", "that", "these", "those", "it", "its", "you", "your", "i", "my",
        "we", "our", "they", "their", "so", "just", "really", "very", "here",
    }
)


def _first_sentence(text: str) -> str:
    cleaned = text.strip()
    if not cleaned:
        return ""
    parts = re.split(r"[.!?\n]+", cleaned, maxsplit=1)
    return parts[0].strip()[:160]


def _extract_key_terms(text: str, limit: int = 8) -> List[str]:
    tokens = re.findall(r"[a-z0-9]{3,}", text.lower())
    seen: Dict[str, int] = {}
    for tok in tokens:
        if tok not in _STOPWORDS:
            seen[tok] = seen.get(tok, 0) + 1
    ranked = sorted(seen.items(), key=lambda kv: (-kv[1], kv[0]))
    return [k for k, _ in ranked[:limit]]


def extract_concept(
    video: VideoRecord,
    mode: str = "transcript",
) -> ConceptExtraction:
    """Extract a specific creative concept from a video under a given modality mode.

    Args:
        video: Normalized VideoRecord.
        mode: One of "caption", "transcript", or "multimodal".
    """
    transcript = video.transcript.strip()
    caption = video.caption.strip()
    on_screen = video.on_screen_text.strip()
    visual_tags_str = " ".join(video.visual_tags)

    is_silent = len(transcript.split()) < 6
    is_visually_driven = is_silent and bool(on_screen or video.visual_tags)

    if mode == "caption":
        source_text = caption
    elif mode == "transcript":
        source_text = transcript if transcript else caption
    elif mode == "visual":
        parts = [p for p in (on_screen, visual_tags_str) if p]
        source_text = " | ".join(parts)
    elif mode == "multimodal":
        parts = [p for p in (transcript, on_screen, visual_tags_str, caption) if p]
        source_text = " | ".join(parts)
    else:
        raise ValueError(f"Unsupported mode: {mode}")

    matched_label = "emerging_specific_concept"
    matched_mechanism = "Specific narrative or visual premise"
    confidence = 0.55

    for label, mechanism, pattern in _CONCEPT_PATTERNS:
        if pattern.search(source_text):
            matched_label = label
            matched_mechanism = mechanism
            confidence = 0.88
            break

    hook_phrase = _first_sentence(transcript or on_screen or caption)
    key_terms = _extract_key_terms(source_text, limit=8)
    visual_summary = (
        f"on_screen={on_screen[:80]}; tags={','.join(video.visual_tags[:5])}"
        if (on_screen or video.visual_tags)
        else "none"
    )

    concept_text = " ".join(
        part
        for part in [
            matched_label.replace("_", " "),
            hook_phrase,
            " ".join(key_terms),
            on_screen if mode in ("visual", "multimodal") else "",
            visual_tags_str if mode in ("visual", "multimodal") else "",
        ]
        if part
    )

    return ConceptExtraction(
        video_id=video.video_id,
        concept_label=matched_label,
        concept_text=concept_text,
        hook_phrase=hook_phrase,
        mechanism=matched_mechanism,
        visual_cue_summary=visual_summary,
        is_visually_driven=is_visually_driven,
        confidence=confidence,
    )
