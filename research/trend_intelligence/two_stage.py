"""Two-stage trend matching: embedding retrieval + selective pairwise verification.

Avoids forcing borderline videos into existing clusters by returning an explicit
'uncertain' outcome when Stage 1 retrieves a candidate that fails Stage 2 verification.
"""

from dataclasses import dataclass
from typing import Dict, Optional

from .embeddings import SparseVector, cosine_similarity
from .models import ConceptExtraction, TrendCluster, VideoRecord


@dataclass
class VerificationDecision:
    """Result of two-stage candidate retrieval and pairwise verification."""

    outcome: str  # "assigned", "uncertain", "new_cluster"
    cluster_id: Optional[str]
    retrieval_similarity: float
    verification_similarity: float
    reason: str


def verify_pair(
    candidate_concept: ConceptExtraction,
    candidate_vec: SparseVector,
    seed_concept: ConceptExtraction,
    seed_vec: SparseVector,
    verify_threshold: float,
) -> tuple[bool, float, str]:
    """Verify whether a candidate video shares the seed video's specific concept."""
    pair_sim = cosine_similarity(candidate_vec, seed_vec)
    same_named_pattern = (
        candidate_concept.concept_label != "emerging_specific_concept"
        and candidate_concept.concept_label == seed_concept.concept_label
    )
    if pair_sim >= verify_threshold:
        return True, pair_sim, "verified_by_pairwise_similarity"
    if same_named_pattern and pair_sim >= (verify_threshold - 0.08):
        return True, pair_sim, "verified_by_pattern_and_similarity"
    return False, pair_sim, "failed_pairwise_verification"


def evaluate_two_stage(
    video: VideoRecord,
    concept: ConceptExtraction,
    vector: SparseVector,
    clusters: Dict[str, TrendCluster],
    seed_concepts: Dict[str, ConceptExtraction],
    seed_vectors: Dict[str, SparseVector],
    retrieval_threshold: float,
    verify_threshold: float,
) -> VerificationDecision:
    """Run Stage 1 retrieval followed by Stage 2 pairwise verification."""
    best_cluster: Optional[TrendCluster] = None
    best_sim = -1.0
    for cluster in clusters.values():
        sim = cosine_similarity(vector, cluster.centroid)
        if sim > best_sim:
            best_sim = sim
            best_cluster = cluster

    if best_cluster is None or best_sim < retrieval_threshold:
        return VerificationDecision(
            outcome="new_cluster",
            cluster_id=None,
            retrieval_similarity=round(max(0.0, best_sim), 4),
            verification_similarity=0.0,
            reason="below_retrieval_threshold",
        )

    seed_id = best_cluster.seed_video_id
    seed_c = seed_concepts.get(seed_id)
    seed_v = seed_vectors.get(seed_id)
    if seed_c is None or seed_v is None:
        return VerificationDecision(
            outcome="uncertain",
            cluster_id=best_cluster.cluster_id,
            retrieval_similarity=round(best_sim, 4),
            verification_similarity=0.0,
            reason="missing_seed_reference",
        )

    ok, pair_sim, reason = verify_pair(
        concept, vector, seed_c, seed_v, verify_threshold=verify_threshold
    )
    return VerificationDecision(
        outcome="assigned" if ok else "uncertain",
        cluster_id=best_cluster.cluster_id if ok else None,
        retrieval_similarity=round(best_sim, 4),
        verification_similarity=round(pair_sim, 4),
        reason=reason,
    )
