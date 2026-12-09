# Hybrid RAG & Embedding Architecture — MedAdapt AI

Backend modules: `backend/core/knowledge_service/embedder.py`, `backend/core/knowledge_service/rag_pipeline.py`, `backend/core/knowledge_service/explanation_engine.py`

## Pipeline Overview

```mermaid
flowchart LR
    Q["Clinical Query & Context"] --> EMB["embed_query(): biomedical-hybrid-dense-v1 (256d L2-norm)"]
    Q --> BM["BM25 Okapi Lexical Scorer (k1=1.5, b=0.75)"]
    DB[("DocumentChunk + ChunkEmbedding (SQLite / PostgreSQL JSON Vectors)")] --> BM
    DB --> VEC["Vector Cosine Retrieval"]
    EMB --> VEC
    BM --> RRF["Reciprocal Rank Fusion (k=60) + Metadata Filters"]
    VEC --> RRF
    RRF --> RR["Cross-Term / Heading / Bigram / Trust-Tier Reranker"]
    RR --> FLT{"Score >= min_relevance_score?"}
    FLT -->|No| INS["Explicit state: insufficient_evidence"]
    FLT -->|Yes| PASS["Verified Structured Evidence Passages"]
    PASS --> LLM["Gemini Adapter or GroundedFallbackExplanationAdapter (Pydantic Validated)"]
```

## Design Decisions & Constraints

1. **Unified Relational + Cached Vector Storage (SQLite & PostgreSQL Compatible)**:
   - Because `pgvector` is not installed in `.venv311` and the repository supports zero-dependency SQLite in development/CI alongside PostgreSQL, normalized unit L2 embeddings (`256`-dim `float32` lists) are cached directly in `ChunkEmbedding` keyed by `(embedding_model, embedding_version, content_checksum)`.
   - Unchanged chunks never trigger re-embedding (`ensure_chunk_embeddings` reports cache hits vs computed chunks).
2. **Biomedical Embedding Evaluation**:
   - `biomedical-hybrid-dense-v1` combines signed feature hashing over tokens, biomedical domain term boosting (`BIOMEDICAL_BOOST_TERMS` — `consolidation`, `opacity`, `effusion`, `abstention`, `gradcam`, etc.), bigrams, and 3-to-4 character subword n-grams.
   - Optional `GeminiEmbeddingProvider` (`models/text-embedding-004`) activates only when `RAG_EMBEDDING_PROVIDER=gemini` and `GEMINI_API_KEY` are explicitly configured; otherwise inference falls back deterministically offline.
3. **Structured Explanation Engine (`StructuredExplanation` Pydantic Schema)**:
   - `GeminiExplanationAdapter` enforces JSON output schema, timeout (`RAG_REQUEST_TIMEOUT_SECONDS`), token cap, and PHI-free prompts.
   - `GroundedFallbackExplanationAdapter` synthesizes cited, mode-specific explanations cleanly when no external LLM key is configured.
