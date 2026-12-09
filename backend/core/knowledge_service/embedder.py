"""Versioned embedding pipeline with caching and optional hosted provider support.

Evaluates biomedical lexical-morphological dense projections (`biomedical-hybrid-dense-v1`)
which run deterministically offline without external weights, and optionally integrates
Gemini `text-embedding-004` when explicitly configured. Unchanged chunks are served from
the `ChunkEmbedding` database cache keyed by (model, version, content_checksum).
"""

from __future__ import annotations

import hashlib
import math
import os
import re
from typing import Sequence

import numpy as np

from .models import ChunkEmbedding, DocumentChunk

DEFAULT_EMBEDDING_MODEL = 'biomedical-hybrid-dense-v1'
DEFAULT_EMBEDDING_VERSION = 'emb-v3.0-biomed256'
DEFAULT_DIMENSION = 256

BIOMEDICAL_BOOST_TERMS = frozenset({
    'pneumonia', 'consolidation', 'infiltrate', 'opacity', 'opacities', 'effusion',
    'pleural', 'atelectasis', 'pneumothorax', 'edema', 'cardiomegaly', 'nodule',
    'radiograph', 'radiography', 'thoracic', 'alveolar', 'interstitial', 'bilateral',
    'tachypnea', 'hypoxia', 'hypoxemia', 'spo2', 'auscultation', 'crackles', 'fever',
    'severity', 'curb65', 'antibiotic', 'triage', 'calibration', 'uncertainty',
    'abstention', 'entropy', 'sensitivity', 'specificity', 'gradcam', 'saliency',
    'tuberculosis', 'sepsis', 'ards', 'bronchogram', 'silhouette', 'costophrenic',
})

_TOKEN_RE = re.compile(r'[a-z0-9]{2,}')


def _stable_index_and_sign(feature: str, dimension: int) -> tuple[int, float]:
    digest = hashlib.blake2b(feature.encode('utf-8'), digest_size=8).digest()
    raw = int.from_bytes(digest, 'little')
    idx = raw % dimension
    sign = 1.0 if ((raw >> 31) & 1) == 0 else -1.0
    return idx, sign


def embed_text_local(text: str, *, dimension: int = DEFAULT_DIMENSION) -> list[float]:
    """Generate a deterministic L2-normalized dense biomedical feature vector."""
    vec = np.zeros(dimension, dtype=np.float32)
    tokens = _TOKEN_RE.findall(text.lower())
    if not tokens:
        return vec.tolist()

    for token in tokens:
        weight = 2.4 if token in BIOMEDICAL_BOOST_TERMS else 1.0
        idx, sign = _stable_index_and_sign(f'w:{token}', dimension)
        vec[idx] += sign * weight
        # Character 3-5 n-grams capture morphological overlap across clinical variants
        padded = f'<{token}>'
        for n in (3, 4):
            if len(padded) >= n:
                for i in range(len(padded) - n + 1):
                    gram = padded[i : i + n]
                    g_idx, g_sign = _stable_index_and_sign(f'g:{gram}', dimension)
                    vec[g_idx] += g_sign * (0.35 * weight)

    for left, right in zip(tokens, tokens[1:]):
        b_idx, b_sign = _stable_index_and_sign(f'b:{left}_{right}', dimension)
        vec[b_idx] += b_sign * 1.25

    norm = float(np.linalg.norm(vec))
    if norm > 0.0:
        vec = vec / norm
    return [round(float(v), 6) for v in vec]


def get_active_embedding_spec() -> tuple[str, str]:
    provider = os.getenv('RAG_EMBEDDING_PROVIDER', '').strip().lower()
    model = os.getenv('RAG_EMBEDDING_MODEL', '').strip()
    api_key = os.getenv('GEMINI_API_KEY', '').strip()
    if provider == 'gemini' and api_key:
        return model or 'models/text-embedding-004', 'emb-v3.0-gemini'
    return DEFAULT_EMBEDDING_MODEL, DEFAULT_EMBEDDING_VERSION


def generate_embedding_batch(texts: Sequence[str], *, model_name: str | None = None) -> tuple[str, str, list[list[float]]]:
    """Compute embeddings in batch for a list of strings."""
    active_model, active_version = get_active_embedding_spec()
    chosen_model = model_name or active_model

    if chosen_model.startswith('models/') and os.getenv('GEMINI_API_KEY', '').strip():
        try:
            import google.generativeai as genai

            genai.configure(api_key=os.getenv('GEMINI_API_KEY', '').strip())
            vectors: list[list[float]] = []
            for text in texts:
                res = genai.embed_content(model=chosen_model, content=text)
                arr = np.asarray(res['embedding'], dtype=np.float32)
                norm = float(np.linalg.norm(arr))
                if norm > 0:
                    arr = arr / norm
                vectors.append(arr.tolist())
            return chosen_model, 'emb-v3.0-gemini', vectors
        except Exception:
            # Explicit deterministic local fallback if remote embedding API fails
            pass

    return (
        DEFAULT_EMBEDDING_MODEL,
        DEFAULT_EMBEDDING_VERSION,
        [embed_text_local(t) for t in texts],
    )


def embed_query(query: str, *, target_model: str | None = None) -> list[float]:
    _, _, vectors = generate_embedding_batch([query], model_name=target_model)
    return vectors[0] if vectors else [0.0] * DEFAULT_DIMENSION


def ensure_chunk_embeddings(
    chunks: Sequence[DocumentChunk],
    *,
    return_vectors: bool = False,
) -> dict[str, Any]:
    """Cache embeddings in DB and avoid recomputing unchanged chunks."""
    if not chunks:
        return {'cached': 0, 'computed': 0, 'vectorsByChunkId': {}} if return_vectors else {'cached': 0, 'computed': 0}

    active_model, active_version = get_active_embedding_spec()
    existing = {
        emb.chunk_id: emb
        for emb in ChunkEmbedding.objects.filter(chunk_id__in=[c.id for c in chunks])
    }

    to_compute: list[DocumentChunk] = []
    cached_count = 0
    vectors_by_chunk: dict[Any, list[float]] = {}
    for chunk in chunks:
        emb = existing.get(chunk.id)
        if (
            emb is not None
            and emb.content_checksum == chunk.chunk_checksum
            and emb.embedding_model == active_model
            and emb.embedding_version == active_version
        ):
            cached_count += 1
            vectors_by_chunk[chunk.id] = emb.vector_json
        else:
            to_compute.append(chunk)

    if to_compute:
        model_used, version_used, vectors = generate_embedding_batch([c.normalized_text for c in to_compute])
        for chunk, vec in zip(to_compute, vectors):
            ChunkEmbedding.objects.update_or_create(
                chunk=chunk,
                defaults={
                    'embedding_model': model_used,
                    'embedding_version': version_used,
                    'dimension': len(vec),
                    'vector_json': vec,
                    'content_checksum': chunk.chunk_checksum,
                },
            )
            vectors_by_chunk[chunk.id] = vec

    result: dict[str, Any] = {'cached': cached_count, 'computed': len(to_compute)}
    if return_vectors:
        result['vectorsByChunkId'] = vectors_by_chunk
    return result


def cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    arr_a = np.asarray(a, dtype=np.float32)
    arr_b = np.asarray(b, dtype=np.float32)
    denom = float(np.linalg.norm(arr_a) * np.linalg.norm(arr_b))
    if denom <= 0.0 or not math.isfinite(denom):
        return 0.0
    return float(np.dot(arr_a, arr_b) / denom)
