"""Incremental trend clustering and derivative identification."""

from typing import Dict, List, Optional

from .embeddings import SparseVector, cosine_similarity, normalize_sparse
from .models import ConceptExtraction, DerivativeMember, TrendCluster, VideoRecord


def _update_centroid(
    centroid: SparseVector, new_vec: SparseVector, old_count: int
) -> SparseVector:
    """Incrementally update an L2-normalized centroid with a new vector."""
    if old_count <= 0 or not centroid:
        return dict(new_vec)
    updated: SparseVector = {}
    weight_old = old_count / (old_count + 1.0)
    weight_new = 1.0 / (old_count + 1.0)
    for k, v in centroid.items():
        updated[k] = v * weight_old
    for k, v in new_vec.items():
        updated[k] = updated.get(k, 0.0) + v * weight_new
    return normalize_sparse(updated)


class IncrementalTrendClusterer:
    """Online/incremental clusterer for creative trend concepts.

    Assigns incoming videos to existing clusters when similarity >= threshold,
    updating centroids in-place without full reclustering.
    """

    def __init__(self, similarity_threshold: float = 0.24) -> None:
        self.similarity_threshold = similarity_threshold
        self.clusters: Dict[str, TrendCluster] = {}
        self._video_vectors: Dict[str, SparseVector] = {}
        self._next_id = 1

    def add_video(
        self,
        video: VideoRecord,
        concept: ConceptExtraction,
        vector: SparseVector,
    ) -> TrendCluster:
        """Assign a single video to an existing cluster or create a new one.

        Idempotent on video_id: re-ingesting an existing video returns its
        current cluster without duplicating members or drifting the centroid.
        """
        if video.video_id in self._video_vectors:
            for cluster in self.clusters.values():
                if any(m.video_id == video.video_id for m in cluster.members):
                    return cluster

        self._video_vectors[video.video_id] = vector

        best_cluster: Optional[TrendCluster] = None
        best_sim = -1.0
        for cluster in self.clusters.values():
            sim = cosine_similarity(vector, cluster.centroid)
            if (
                concept.concept_label != "emerging_specific_concept"
                and cluster.concept_label == concept.concept_label
            ):
                sim = min(1.0, sim + 0.12)
            if sim > best_sim:
                best_sim = sim
                best_cluster = cluster

        if best_cluster is not None and best_sim >= self.similarity_threshold:
            cluster = best_cluster
            old_count = len(cluster.members)
            cluster.centroid = _update_centroid(cluster.centroid, vector, old_count)
            cluster.niches[video.niche] = cluster.niches.get(video.niche, 0) + 1
            if (
                cluster.concept_label == "emerging_specific_concept"
                and concept.concept_label != "emerging_specific_concept"
            ):
                cluster.concept_label = concept.concept_label
        else:
            cid = f"trend_{self._next_id:04d}"
            self._next_id += 1
            cluster = TrendCluster(
                cluster_id=cid,
                concept_label=concept.concept_label,
                representative_text=concept.hook_phrase or concept.concept_text[:120],
                seed_video_id=video.video_id,
                scope="niche_trend",
                niches={video.niche: 1},
                members=[],
                centroid=dict(vector),
            )
            self.clusters[cid] = cluster
            best_sim = 1.0

        # Determine seed & derivative role
        seed_vec = self._video_vectors.get(cluster.seed_video_id, vector)
        sim_to_seed = cosine_similarity(vector, seed_vec)

        if not cluster.members:
            role = "seed"
        else:
            seed_niche = cluster.members[0].niche
            if video.published_at < cluster.members[0].published_at:
                # Earlier video discovered later: promote to seed and demote previous seed
                for existing in cluster.members:
                    if existing.role == "seed":
                        existing.role = (
                            "cross_niche_adaptation"
                            if existing.niche != video.niche
                            else "direct_derivative"
                        )
                cluster.seed_video_id = video.video_id
                role = "seed"
            elif video.niche != seed_niche:
                role = "cross_niche_adaptation"
            else:
                role = "direct_derivative"

        cluster.members.append(
            DerivativeMember(
                video_id=video.video_id,
                creator_id=video.creator_id,
                niche=video.niche,
                platform=video.platform,
                published_at=video.published_at,
                role=role,
                similarity_to_centroid=round(best_sim, 4),
                similarity_to_seed=round(sim_to_seed, 4),
                url=video.url,
            )
        )
        cluster.members.sort(key=lambda m: m.published_at)
        cluster.scope = (
            "cross_niche_pattern" if len(cluster.niches) >= 3 else "niche_trend"
        )
        return cluster

    def get_clusters(self, min_members: int = 1) -> List[TrendCluster]:
        """Return clusters filtered by minimum member count."""
        return [
            c for c in self.clusters.values() if len(c.members) >= min_members
        ]
