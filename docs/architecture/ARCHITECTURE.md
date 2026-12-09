# MedAdapt AI — System Architecture

## 1. Layered Modular Design

```mermaid
flowchart LR
    UI["Next.js 15 Frontend (xraysetu/)"] -->|HttpOnly Cookies + CSRF + X-Request-ID| API["Django 5.2 REST API (backend/core/)"]
    API --> AUTH["auth_service (Cookie JWT, OAuth, RBAC, Throttles)"]
    API --> IMG["imaging_service (Quality Guardian -> CNN -> MC Dropout -> Abstention -> XAI)"]
    IMG --> POL["ContextPolicyEngine (4 Modes + 6 Invariants)"]
    IMG --> GUARD["Responsible AI Guardrails (Input / Retrieval / Output)"]
    API --> KNOW["knowledge_service (Curated Docs + BM25/Dense RRF + Reranker)"]
    API --> EVAL["research_eval (4-Condition Study + Stats + Benchmarks)"]
    IMG & KNOW & EVAL --> DB[("PostgreSQL 16 (Prod) / SQLite (Dev)")]
```

## 2. Clean Service Boundaries
1. **Authentication & Security (`auth_service`)**: HttpOnly JWT cookies (`xray_access`, `xray_refresh`), refresh rotation + blacklist, CSRF, role checks (`clinician`, `reviewer`, `admin`).
2. **Imaging & Uncertainty Pipeline (`imaging_service/pipeline.py`)**: Deterministic stages (`ScanQualityGuardian` -> `preproc-v2.0-gray150-unit` -> `ModelLoader` -> 12-pass MC Dropout -> `evaluate_abstention_policy` -> 4-method XAI `localization.py`).
3. **Adaptive Intelligence (`adaptive_policy.py`)**: Modulates density, glossary depth, and section order cleanly without touching raw predictions (`48/48` invariants).
4. **Grounded RAG (`knowledge_service/`)**: Allowlisted open-access ingestion, SHA-256 chunk checksums, cached `ChunkEmbedding` vectors, BM25 + vectorized cosine + RRF + multi-signal rerank + OOD content coverage guard.
5. **HITL & Immutable Replay (`models.py`, `phase3_views.py`, `replay.py`)**: `DisagreementRecord`, `CuratedFeedbackRecord`, and SHA-256 hash-chained `AnalysisEvent` log.
6. **Controlled Evaluation (`research_eval/`)**: Condition-gated crossover study APIs, McNemar/Wilson/Bootstrap statistics, and automated benchmark runners.
