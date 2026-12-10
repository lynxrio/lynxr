"""Offline evaluation harness comparing baselines and modalities."""

import time
import tracemalloc
from typing import Dict, List, Optional, Tuple

from .clustering import IncrementalTrendClusterer
from .concept_extractor import extract_concept
from .embeddings import EmbeddingProvider, LocalTfidfCharNgramEmbedder
from .models import ModalityEvalResult, TrendCluster, VideoRecord


def _pairwise_metrics(
    clusters: List[TrendCluster], ground_truth: Dict[str, str]
) -> Tuple[float, float, float, float]:
    """Compute pairwise precision, recall, F1, and cluster purity."""
    pred_label: Dict[str, str] = {}
    for c in clusters:
        for m in c.members:
            pred_label[m.video_id] = c.cluster_id

    ids = sorted(ground_truth.keys())
    tp = fp = fn = 0
    for i in range(len(ids)):
        for j in range(i + 1, len(ids)):
            a, b = ids[i], ids[j]
            same_gt = ground_truth[a] == ground_truth[b]
            same_pred = pred_label.get(a) == pred_label.get(b)
            if same_gt and same_pred:
                tp += 1
            elif not same_gt and same_pred:
                fp += 1
            elif same_gt and not same_pred:
                fn += 1

    precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = (
        2 * precision * recall / (precision + recall)
        if (precision + recall) > 0
        else 0.0
    )

    # Cluster purity
    total_correct = 0
    total_items = 0
    for c in clusters:
        gt_counts: Dict[str, int] = {}
        for m in c.members:
            gt = ground_truth[m.video_id]
            gt_counts[gt] = gt_counts.get(gt, 0) + 1
        if gt_counts:
            total_correct += max(gt_counts.values())
            total_items += len(c.members)
    purity = total_correct / total_items if total_items > 0 else 0.0

    return round(precision, 4), round(recall, 4), round(f1, 4), round(purity, 4)


def run_modality_evaluation(
    videos: List[VideoRecord],
    mode: str,
    similarity_threshold: float = 0.24,
    embedder: Optional[EmbeddingProvider] = None,
) -> Tuple[ModalityEvalResult, List[TrendCluster]]:
    """Run concept extraction + incremental clustering in a given mode and evaluate."""
    tracemalloc.start()
    t0 = time.perf_counter()
    concepts = [extract_concept(v, mode=mode) for v in videos]
    active_embedder = embedder or LocalTfidfCharNgramEmbedder()
    active_embedder.fit([c.concept_text for c in concepts])

    clusterer = IncrementalTrendClusterer(similarity_threshold=similarity_threshold)
    for v, c in zip(videos, concepts):
        vec = active_embedder.embed(c.concept_text)
        clusterer.add_video(v, c, vec)

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    _, peak_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    peak_memory_kb = round(peak_bytes / 1024.0, 2)

    clusters = clusterer.get_clusters(min_members=1)
    multi_clusters = [c for c in clusters if len(c.members) >= 2]

    gt = {v.video_id: v.ground_truth_trend or v.video_id for v in videos}
    prec, rec, f1, purity = _pairwise_metrics(clusters, gt)

    # Hypothetical external provider cost model (per video):
    # - caption: ~$0.0001/video (metadata only)
    # - transcript: ~$0.0015/video (Whisper + embedding)
    # - visual: ~$0.0070/video (frame extraction + vision)
    # - multimodal: ~$0.0085/video (Whisper + frame extraction + vision)
    per_video_cost = {
        "caption": 0.0001,
        "transcript": 0.0015,
        "visual": 0.0070,
        "multimodal": 0.0085,
    }[mode]
    total_cost = round(per_video_cost * len(videos), 5)
    useful = max(1, len(multi_clusters))
    cost_per_discovery = round(total_cost / useful, 5)

    return (
        ModalityEvalResult(
            name=mode,
            pairwise_precision=prec,
            pairwise_recall=rec,
            pairwise_f1=f1,
            cluster_purity=purity,
            latency_ms=elapsed_ms,
            estimated_cost_usd=total_cost,
            cost_per_useful_discovery_usd=cost_per_discovery,
            discovered_trends=len(multi_clusters),
            peak_memory_kb=peak_memory_kb,
            measured_local_cost_usd=0.0,
        ),
        clusters,
    )
