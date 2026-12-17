"""CLI entrypoint for running Trend Intelligence V2 offline evaluation."""

import json
from dataclasses import asdict
from datetime import datetime, timezone

from .embeddings import OllamaEmbedder
from .evaluation import run_modality_evaluation
from .ranking import TrendPerformanceRanker
from .synthetic_dataset import load_heldout_benchmark


def main() -> None:
    videos = load_heldout_benchmark()
    videos_by_id = {v.video_id: v for v in videos}

    eval_results = []
    multimodal_clusters = []
    for mode in ("caption", "transcript", "visual", "multimodal"):
        res, clusters = run_modality_evaluation(videos, mode=mode)
        eval_results.append(asdict(res))
        if mode == "multimodal":
            multimodal_clusters = [c for c in clusters if len(c.members) >= 2]

    # Compare local pretrained Ollama embedder on transcript mode if available
    try:
        ollama_res, _ = run_modality_evaluation(
            videos,
            mode="transcript",
            similarity_threshold=0.65,
            embedder=OllamaEmbedder(model="nomic-embed-text"),
        )
        ollama_dict = asdict(ollama_res)
        ollama_dict["name"] = "transcript_ollama_nomic_embed_text"
        eval_results.append(ollama_dict)
    except Exception:
        pass

    ranker = TrendPerformanceRanker(
        reference_now=datetime(2026, 12, 10, 12, 0, 0, tzinfo=timezone.utc)
    )
    ranked = [asdict(r) for r in ranker.rank(multimodal_clusters, videos_by_id)]

    output = {
        "dataset_size": len(videos),
        "modality_comparison": eval_results,
        "ranked_trends": ranked,
        "clusters": [
            {
                "cluster_id": c.cluster_id,
                "concept_label": c.concept_label,
                "scope": c.scope,
                "seed_video_id": c.seed_video_id,
                "niches": c.niches,
                "members": [asdict(m) for m in c.members],
            }
            for c in multimodal_clusters
        ],
    }
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
