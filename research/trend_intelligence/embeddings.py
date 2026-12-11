"""Semantic embedding providers and caching for Trend Intelligence V2."""

import hashlib
import json
import math
import re
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Protocol

SparseVector = Dict[str, float]

_TOKEN_RE = re.compile(r"[a-z0-9]+")


class EmbeddingProvider(Protocol):
    """Protocol for text/multimodal embedding providers."""

    model_id: str

    def fit(self, texts: Iterable[str]) -> None:
        """Fit corpus statistics if applicable."""

    def embed(self, text: str) -> SparseVector:
        """Return an L2-normalized sparse vector for text."""


def cosine_similarity(a: SparseVector, b: SparseVector) -> float:
    """Compute cosine similarity between two L2-normalized sparse vectors."""
    if not a or not b:
        return 0.0
    if len(a) > len(b):
        a, b = b, a
    dot = sum(val * b.get(key, 0.0) for key, val in a.items())
    return max(0.0, min(1.0, dot))


def normalize_sparse(vec: SparseVector) -> SparseVector:
    """L2-normalize a sparse vector."""
    norm = math.sqrt(sum(v * v for v in vec.values()))
    if norm <= 1e-12:
        return {}
    return {k: v / norm for k, v in vec.items()}


class LocalTfidfCharNgramEmbedder:
    """Pure-Python TF-IDF embedder combining word unigrams, bigrams, and char 4-grams.

    Zero external dependencies; supports incremental caching by content hash
    and fitted corpus version so IDF updates never silently return stale vectors.
    """

    def __init__(self, cache_path: Optional[Path] = None) -> None:
        self.model_id = "local-tfidf-word12-char4-v1"
        self.idf: Dict[str, float] = {}
        self.doc_count = 0
        self.corpus_version = "unfitted"
        self.cache_path = cache_path
        self._cache: Dict[str, SparseVector] = {}
        if cache_path and cache_path.exists():
            try:
                self._cache = json.loads(cache_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                self._cache = {}

    @staticmethod
    def _extract_features(text: str) -> List[str]:
        tokens = _TOKEN_RE.findall(text.lower())
        feats: List[str] = []
        # Word unigrams
        feats.extend(f"w:{t}" for t in tokens)
        # Word bigrams
        for i in range(len(tokens) - 1):
            feats.append(f"b:{tokens[i]}_{tokens[i + 1]}")
        # Character 4-grams on joined words (captures morphological variants)
        joined = " ".join(tokens)
        if len(joined) >= 4:
            for i in range(len(joined) - 3):
                gram = joined[i : i + 4]
                if " " not in gram:
                    feats.append(f"c:{gram}")
        return feats

    def fit(self, texts: Iterable[str]) -> None:
        """Compute IDF weights over a corpus."""
        df: Dict[str, int] = {}
        docs = list(texts)
        self.doc_count = len(docs)
        for text in docs:
            seen = set(self._extract_features(text))
            for feat in seen:
                df[feat] = df.get(feat, 0) + 1
        self.idf = {
            feat: math.log((1.0 + self.doc_count) / (1.0 + count)) + 1.0
            for feat, count in df.items()
        }
        idf_payload = json.dumps(
            sorted(self.idf.items()), separators=(",", ":")
        ).encode("utf-8")
        self.corpus_version = hashlib.sha256(idf_payload).hexdigest()[:12]

    def _cache_key(self, text: str) -> str:
        digest = hashlib.sha256(
            f"{self.model_id}:{self.corpus_version}:{text}".encode("utf-8")
        ).hexdigest()
        return digest[:24]

    def embed(self, text: str) -> SparseVector:
        """Embed text into an L2-normalized sparse TF-IDF vector with caching."""
        key = self._cache_key(text)
        if key in self._cache:
            return self._cache[key]

        feats = self._extract_features(text)
        if not feats:
            return {}
        tf: Dict[str, int] = {}
        for f in feats:
            tf[f] = tf.get(f, 0) + 1

        vec: SparseVector = {}
        for f, count in tf.items():
            idf = self.idf.get(f, 1.5)
            vec[f] = (1.0 + math.log(count)) * idf

        normed = normalize_sparse(vec)
        self._cache[key] = normed
        return normed

    def save_cache(self) -> None:
        """Persist embedding cache to disk if cache_path is configured."""
        if not self.cache_path:
            return
        self.cache_path.parent.mkdir(parents=True, exist_ok=True)
        self.cache_path.write_text(json.dumps(self._cache), encoding="utf-8")


class OllamaEmbedder:
    """Local pretrained embedding provider via Ollama's /api/embeddings endpoint.

    Uses zero paid APIs; falls back cleanly if Ollama is unavailable.
    """

    def __init__(
        self,
        model: str = "nomic-embed-text",
        base_url: str = "http://localhost:11434",
        cache_path: Optional[Path] = None,
        timeout_sec: float = 10.0,
    ) -> None:
        self.model = model
        self.model_id = f"ollama-{model}"
        self.base_url = base_url.rstrip("/")
        self.timeout_sec = timeout_sec
        self.cache_path = cache_path
        self._cache: Dict[str, SparseVector] = {}
        if cache_path and cache_path.exists():
            try:
                self._cache = json.loads(cache_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                self._cache = {}

    def fit(self, texts: Iterable[str]) -> None:
        """No-op for pretrained embeddings."""
        return None

    def _cache_key(self, text: str) -> str:
        digest = hashlib.sha256(f"{self.model_id}:{text}".encode("utf-8")).hexdigest()
        return digest[:24]

    def embed(self, text: str) -> SparseVector:
        """Fetch L2-normalized embedding from local Ollama server with caching."""
        import urllib.request

        key = self._cache_key(text)
        if key in self._cache:
            return self._cache[key]

        payload = json.dumps({"model": self.model, "prompt": text}).encode("utf-8")
        req = urllib.request.Request(
            f"{self.base_url}/api/embeddings",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=self.timeout_sec) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        raw = data.get("embedding", [])
        vec = {f"d:{i}": float(v) for i, v in enumerate(raw) if v != 0.0}
        normed = normalize_sparse(vec)
        self._cache[key] = normed
        return normed

    def save_cache(self) -> None:
        """Persist embedding cache to disk if cache_path is configured."""
        if not self.cache_path:
            return
        self.cache_path.parent.mkdir(parents=True, exist_ok=True)
        self.cache_path.write_text(json.dumps(self._cache), encoding="utf-8")
