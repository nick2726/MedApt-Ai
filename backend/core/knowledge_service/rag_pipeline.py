"""Hybrid RAG retrieval (BM25 + Dense Vector + Reciprocal Rank Fusion + Reranking)."""

from __future__ import annotations

import math
import re
import time
from collections import Counter
from typing import Any

import numpy as np

from .embedder import DEFAULT_DIMENSION, embed_query, ensure_chunk_embeddings
from .models import DocumentChunk

_TOKEN_RE = re.compile(r'[a-z0-9]{2,}')
_QUERY_STOPWORDS = frozenset({
    'what', 'when', 'where', 'which', 'why', 'how', 'the', 'and', 'for', 'with',
    'that', 'this', 'from', 'does', 'must', 'can', 'are', 'should', 'explain',
    'provide', 'about', 'into', 'between', 'over', 'after', 'based', 'your', 'mean', 'not',
})
_RETRIEVAL_INDEX_CACHE: dict[tuple[str, ...], dict[str, Any]] = {}

TRUST_TIER_WEIGHT = {
    'authoritative_guideline': 0.06,
    'peer_reviewed_research': 0.04,
    'institutional_protocol': 0.02,
    'unverified': -1.0,
}


def _tokenize(text: str) -> list[str]:
    return _TOKEN_RE.findall((text or '').lower())


def _bm25_scores(query_tokens: list[str], corpus_tokens: list[list[str]], *, k1: float = 1.5, b: float = 0.75) -> list[float]:
    n_docs = len(corpus_tokens)
    if n_docs == 0 or not query_tokens:
        return [0.0] * n_docs

    avgdl = sum(len(doc) for doc in corpus_tokens) / max(1, n_docs)
    df: Counter[str] = Counter()
    for doc in corpus_tokens:
        for term in set(doc):
            df[term] += 1

    scores: list[float] = []
    q_counts = Counter(query_tokens)
    for doc in corpus_tokens:
        doc_len = len(doc)
        tf = Counter(doc)
        score = 0.0
        for term, q_freq in q_counts.items():
            freq = tf.get(term, 0)
            if freq == 0:
                continue
            idf = math.log(1.0 + (n_docs - df[term] + 0.5) / (df[term] + 0.5))
            denom = freq + k1 * (1.0 - b + b * (doc_len / max(1.0, avgdl)))
            score += q_freq * idf * ((freq * (k1 + 1.0)) / max(1e-9, denom))
        scores.append(score)
    return scores


def build_clinical_query(
    *,
    question: str = '',
    model_output: dict[str, Any] | None = None,
    quality_result: dict[str, Any] | None = None,
    uncertainty: dict[str, Any] | None = None,
    abstention: dict[str, Any] | None = None,
    clinical_context: dict[str, Any] | None = None,
) -> str:
    """Construct a de-identified retrieval query from actual findings and clinical context."""
    parts: list[str] = []
    if question.strip():
        parts.append(question.strip())

    out = model_output or {}
    raw_score = out.get('rawScore')
    if isinstance(raw_score, (int, float)):
        parts.append('pneumonia consolidation chest radiograph infiltrate')
        if raw_score < 0.35:
            parts.append('normal chest xray negative limitation differential')
    if quality_result and quality_result.get('status') in {'failed', 'needs_review'}:
        parts.append('chest radiograph artefact quality underexposure overexposure blur truncation')
    if abstention and abstention.get('abstained'):
        parts.append('uncertainty abstention calibration grad-cam saliency boundary')
    elif uncertainty and uncertainty.get('uncertaintyLevel') in {'moderate', 'high'}:
        parts.append('predictive entropy calibration limitation')

    ctx = clinical_context or {}
    setting = ctx.get('clinicalSetting')
    task = ctx.get('clinicalTask')
    if setting:
        parts.append(f'{setting} clinical assessment')
    if task == 'teaching':
        parts.append('terminology consolidation atelectasis opacity')
    elif task == 'diagnostic_review':
        parts.append('severity assessment differential')

    return ' '.join(parts).strip() or 'pneumonia chest radiograph clinical guidance limitations'


def retrieve_evidence(
    query: str,
    *,
    top_k: int = 4,
    mode: str = 'hybrid_rerank',
    min_relevance_score: float = 0.18,
    document_type: str | None = None,
    organization: str | None = None,
    fresh_only: bool = False,
    max_chunks_per_doc: int = 2,
    rrf_k: int = 60,
) -> dict[str, Any]:
    """Execute BM25, dense vector, hybrid RRF, or hybrid+rerank retrieval over allowlisted chunks."""
    total_start = time.perf_counter()
    top_k = max(1, min(20, int(top_k)))
    q_clean = (query or '').strip()
    if not q_clean:
        return {
            'status': 'insufficient_evidence',
            'mode': mode,
            'query': '',
            'citations': [],
            'message': 'Empty retrieval query; cannot search evidence.',
            'timingsMs': {'totalMs': 0.0},
            'candidateCount': 0,
        }

    qs = DocumentChunk.objects.select_related('document', 'document__source').filter(
        document__is_active=True,
        document__is_deprecated=False,
        document__source__is_allowlisted=True,
    )
    if document_type:
        qs = qs.filter(document__document_type=document_type)
    if organization:
        qs = qs.filter(document__publishing_organization__icontains=organization)

    chunks = list(qs)
    if fresh_only:
        chunks = [c for c in chunks if not c.document.is_stale]

    if not chunks:
        return {
            'status': 'insufficient_evidence',
            'mode': mode,
            'query': q_clean,
            'citations': [],
            'message': 'No active, allowlisted knowledge-base documents matched the retrieval filters.',
            'timingsMs': {'totalMs': round((time.perf_counter() - total_start) * 1000, 2)},
            'candidateCount': 0,
        }

    # Reuse cached embeddings in one DB query pass (eliminates duplicate ChunkEmbedding query)
    t_emb = time.perf_counter()
    emb_res = ensure_chunk_embeddings(chunks, return_vectors=True)
    vectors_by_chunk = emb_res.get('vectorsByChunkId', {})
    emb_cache_info = {'cached': emb_res['cached'], 'computed': emb_res['computed']}
    emb_ms = round((time.perf_counter() - t_emb) * 1000, 2)

    cache_key = tuple(c.chunk_checksum for c in chunks)
    cached_index = _RETRIEVAL_INDEX_CACHE.get(cache_key)
    if cached_index is None:
        c_tokens = [_tokenize(c.normalized_text) for c in chunks]
        d_tokens = [set(toks) for toks in c_tokens]
        mat = np.asarray(
            [vectors_by_chunk.get(c.id) or [0.0] * DEFAULT_DIMENSION for c in chunks],
            dtype=np.float32,
        )
        norms = np.linalg.norm(mat, axis=1)
        cached_index = {
            'corpusTokens': c_tokens,
            'docTokenSets': d_tokens,
            'corpusVocab': set().union(*d_tokens),
            'matrix': mat,
            'norms': norms,
        }
        if len(_RETRIEVAL_INDEX_CACHE) >= 16:
            _RETRIEVAL_INDEX_CACHE.clear()
        _RETRIEVAL_INDEX_CACHE[cache_key] = cached_index

    q_tokens = _tokenize(q_clean)
    q_bigrams = set(zip(q_tokens, q_tokens[1:]))
    content_q_tokens = {t for t in q_tokens if t not in _QUERY_STOPWORDS}

    # BM25 lexical scoring
    t_bm25 = time.perf_counter()
    corpus_tokens = cached_index['corpusTokens']
    doc_token_sets = cached_index['docTokenSets']
    corpus_vocab = cached_index['corpusVocab']

    # Query-level out-of-domain guard: reject mixed/off-topic queries whose content terms mostly never appear in the corpus
    if len(content_q_tokens) >= 4:
        in_vocab_count = len(content_q_tokens & corpus_vocab)
        if (in_vocab_count / len(content_q_tokens)) < 0.50:
            total_ms = round((time.perf_counter() - total_start) * 1000, 2)
            return {
                'status': 'insufficient_evidence',
                'mode': mode,
                'query': q_clean,
                'citations': [],
                'message': 'Query falls predominantly outside the curated clinical knowledge-base vocabulary; abstaining from citation.',
                'timingsMs': {'embeddingMs': emb_ms, 'bm25Ms': 0.0, 'vectorMs': 0.0, 'rerankMs': 0.0, 'totalMs': total_ms},
                'embeddingCache': emb_cache_info,
                'candidateCount': len(chunks),
            }

    bm25_raw = _bm25_scores(q_tokens, corpus_tokens)
    max_bm25 = max(bm25_raw) if bm25_raw else 0.0
    bm25_norm = [(s / max_bm25) if max_bm25 > 0 else 0.0 for s in bm25_raw]
    bm25_ms = round((time.perf_counter() - t_bm25) * 1000, 2)

    # Vectorized dense cosine similarity (cached matrix -> single matmul)
    t_vec = time.perf_counter()
    q_vec = np.asarray(embed_query(q_clean), dtype=np.float32)
    q_norm = float(np.linalg.norm(q_vec))
    if q_norm > 0.0 and chunks:
        q_unit = q_vec / q_norm
        mat = cached_index['matrix']
        norms = cached_index['norms']
        dots = mat @ q_unit
        dense_scores = [
            max(0.0, float(dots[idx] / norms[idx])) if norms[idx] > 0.0 else 0.0
            for idx in range(len(chunks))
        ]
    else:
        dense_scores = [0.0] * len(chunks)
    vec_ms = round((time.perf_counter() - t_vec) * 1000, 2)

    # Rankings for RRF
    bm25_order = sorted(range(len(chunks)), key=lambda i: bm25_raw[i], reverse=True)
    dense_order = sorted(range(len(chunks)), key=lambda i: dense_scores[i], reverse=True)
    bm25_rank = {idx: rank + 1 for rank, idx in enumerate(bm25_order)}
    dense_rank = {idx: rank + 1 for rank, idx in enumerate(dense_order)}

    # Compute primary retrieval score according to mode
    t_rerank = time.perf_counter()
    scored_candidates: list[dict[str, Any]] = []
    q_token_set = set(q_tokens)

    for i, chunk in enumerate(chunks):
        doc_tokens = doc_token_sets[i]
        matched_content = len(content_q_tokens & doc_tokens) if content_q_tokens else 0
        rrf_score = (1.0 / (rrf_k + bm25_rank[i])) + (1.0 / (rrf_k + dense_rank[i]))
        if mode == 'bm25':
            retrieval_score = bm25_norm[i]
            rerank_score = retrieval_score
        elif mode == 'vector':
            retrieval_score = dense_scores[i]
            rerank_score = retrieval_score
        else:
            # Normalize RRF relative to theoretical 2/(rrf_k+1) max
            max_rrf = 2.0 / (rrf_k + 1.0)
            retrieval_score = min(1.0, rrf_score / max_rrf)
            if mode == 'hybrid':
                rerank_score = 0.5 * bm25_norm[i] + 0.5 * dense_scores[i]
            else:
                # Cross-term + section heading + bigram + authoritative trust tier reranker
                overlap = len(q_token_set & doc_tokens) / max(1, len(q_token_set))
                heading_tokens = set(_tokenize(chunk.section_heading))
                heading_bonus = 0.08 * (len(q_token_set & heading_tokens) / max(1, len(q_token_set)))
                doc_bigrams = set(zip(corpus_tokens[i], corpus_tokens[i][1:]))
                bigram_bonus = 0.10 * (len(q_bigrams & doc_bigrams) / max(1, len(q_bigrams))) if q_bigrams else 0.0
                tier_bonus = TRUST_TIER_WEIGHT.get(chunk.document.source.trust_tier, 0.0) * 0.5
                raw_rerank = (
                    0.46 * dense_scores[i]
                    + 0.34 * bm25_norm[i]
                    + 0.20 * overlap
                    + heading_bonus
                    + bigram_bonus
                    + (tier_bonus if (dense_scores[i] > 0.15 or bm25_norm[i] > 0.15) else 0.0)
                )
                if overlap == 0.0 and bm25_norm[i] == 0.0 and dense_scores[i] < 0.20:
                    raw_rerank *= 0.25
                rerank_score = min(1.0, max(0.0, raw_rerank))

        # Zero lexical/semantic or single-token weak match remains below relevance threshold
        if len(content_q_tokens) >= 4 and matched_content < 2 and dense_scores[i] < 0.30:
            rerank_score = min(rerank_score, 0.12)

        scored_candidates.append({
            'chunk': chunk,
            'bm25Score': round(bm25_norm[i], 4),
            'denseScore': round(dense_scores[i], 4),
            'retrievalScore': round(retrieval_score, 4),
            'rerankScore': round(rerank_score, 4),
        })

    scored_candidates.sort(key=lambda item: (item['rerankScore'], item['retrievalScore']), reverse=True)
    rerank_ms = round((time.perf_counter() - t_rerank) * 1000, 2)

    # Relevance cutoff + duplicate document diversification
    selected: list[dict[str, Any]] = []
    seen_checksums: set[str] = set()
    per_doc_counts: Counter[str] = Counter()

    for item in scored_candidates:
        if item['rerankScore'] < min_relevance_score:
            continue
        chunk: DocumentChunk = item['chunk']
        if chunk.chunk_checksum in seen_checksums:
            continue
        doc_key = str(chunk.document_id)
        if per_doc_counts[doc_key] >= max_chunks_per_doc:
            continue
        seen_checksums.add(chunk.chunk_checksum)
        per_doc_counts[doc_key] += 1
        doc = chunk.document
        selected.append({
            'evidenceId': str(chunk.id),
            'documentId': str(doc.id),
            'documentTitle': doc.title,
            'publishingOrganization': doc.publishing_organization,
            'relevantPassage': chunk.text,
            'sourceUrl': doc.source_url,
            'doi': doc.doi_or_identifier,
            'publicationDate': doc.publication_date.isoformat() if doc.publication_date else None,
            'sectionReference': chunk.section_heading or 'Overview',
            'parentSectionId': chunk.parent_section_id,
            'retrievalScore': item['retrievalScore'],
            'rerankScore': item['rerankScore'],
            'bm25Score': item['bm25Score'],
            'denseScore': item['denseScore'],
            'sourceVersion': doc.version,
            'trustTier': doc.source.trust_tier,
            'isStale': doc.is_stale,
            'applicableCondition': doc.research_scope,
            'applicabilityLimitations': (
                f'{doc.document_type.replace("_", " ").capitalize()} ({doc.licensing_info}); '
                'retrieval relevance is not clinical diagnostic certainty.'
            ),
            'chunkChecksum': chunk.chunk_checksum,
        })
        if len(selected) >= top_k:
            break

    total_ms = round((time.perf_counter() - total_start) * 1000, 2)
    if not selected:
        return {
            'status': 'insufficient_evidence',
            'mode': mode,
            'query': q_clean,
            'citations': [],
            'message': 'No allowlisted passage exceeded the minimum relevance threshold; abstaining from literature citation.',
            'timingsMs': {
                'embeddingMs': emb_ms,
                'bm25Ms': bm25_ms,
                'vectorMs': vec_ms,
                'rerankMs': rerank_ms,
                'totalMs': total_ms,
            },
            'embeddingCache': emb_cache_info,
            'candidateCount': len(chunks),
        }

    return {
        'status': 'available',
        'mode': mode,
        'query': q_clean,
        'citations': selected,
        'message': f'Retrieved {len(selected)} allowlisted passage(s) using {mode}.',
        'timingsMs': {
            'embeddingMs': emb_ms,
            'bm25Ms': bm25_ms,
            'vectorMs': vec_ms,
            'rerankMs': rerank_ms,
            'totalMs': total_ms,
        },
        'embeddingCache': emb_cache_info,
        'candidateCount': len(chunks),
    }
