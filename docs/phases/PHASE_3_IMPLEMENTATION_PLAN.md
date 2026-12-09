# Phase 3 Implementation Plan — MedAdapt AI

## 1. Repository Audit Summary (Baseline Before Phase 3)

| Capability Area | Current State | Verified Assets | Gaps Addressed in Phase 3 |
|---|---|---|---|
| **AI Inference, Quality Guardian, Uncertainty & XAI** | **Implemented & Verified (Phase 1–2)** | `pipeline.py`, `quality_guardian.py`, `uncertainty.py`, `calibration.py`, `localization.py`, `evaluation_suite.py`, `benchmark.py` (93 backend tests passing) | Must remain untouched in inference invariance across adaptive assistance modes |
| **Context Adaptation & Assistance Modes** | **Partially Implemented (Frontend-only)** | `context_validation.py`, `assistanceAdaptation.ts` (`quick`, `evidence`, `explain`) | No backend deterministic Context-Policy Engine; missing Focused Review, Detailed Review, Teaching, and Specialist Review modes; mode switch on saved case lacks backend policy synthesis |
| **Clinical Knowledge Base** | **Missing** | `INTEGRATION_CONFIG` env scaffold only | No persisted corpus models, allowlisting, SHA-256 dedup, versioning, PDF/HTML/MD/TXT ingestion, section extraction, or freshness metadata |
| **RAG Retrieval & Embedding Pipeline** | **Missing** | None (frontend `evidence.status` hardcoded `'unavailable'`) | No chunking, cached embeddings, hybrid retrieval (BM25 + dense vector + RRF + cross-encoder/bi-encoder rerank), or structured evidence assembly |
| **Structured LLM Explanation Engine** | **Missing** | `google-generativeai` installed in `.venv311` | No provider-independent LLM adapter (`Gemini` + deterministic grounded fallback), Pydantic schema validation, or safety invariants |
| **Evidence-Grounded Clinician Copilot & Orchestration** | **Partially Implemented (Client-only)** | `ClinicalCopilot.tsx`, `clinicalCopilot.ts`, `ControlledToolPanel.tsx` | Client regex only; lacks persisted case-scoped chat, context summarization, grounded citations, bounded 6-component orchestration, and PII/injection checks |
| **MCP Tool Interoperability** | **Partially Implemented (UI stub)** | `ControlledToolPanel.tsx` (`get_analysis_summary`, `get_quality_status`, `get_evidence_status`) | No backend restricted read-only MCP tool dispatcher with allowlisting, schema validation, auth, rate limiting, and audit trail |
| **Responsible AI Guardrails** | **Missing** | Basic vitals & upload validation | No layered Input / Retrieval / Output guardrails (prompt-injection filtering, citation grounding verification, clinical-scope enforcement) |
| **HITL State Machine, Disagreement & Decision Replay** | **Partially Implemented** | `Analysis`, `AnalysisEvent` (SHA-256 hash chain), `/analyses/<id>/actions`, `/review-queue` | Missing explicit multi-state HITL review transitions (`additional_review_requested`, `under_review`, `reviewed`), dedicated Doctor–AI disagreement records, curated feedback export model, and Decision Replay reconstruction API + timeline UI |
| **RAG Evaluation & Observability** | **Missing** | Classification `evaluation_suite.py` only | No annotated RAG benchmark set comparing BM25 vs. Vector vs. Hybrid vs. Hybrid+Rerank (`Precision@k`, `Recall@k`, `MRR`, `NDCG`, citation correctness, latency) |

---

## 2. Architectural Decisions (Preserving Existing Stack)

```mermaid
flowchart TD
    UI["Next.js 15 Workspace (/result, /review-queue, /knowledge-base, /evaluation)"] --> API["Django 5.2 + DRF + CookieJWT API"]
    API --> CP["Context-Policy Engine (Focused / Detailed / Teaching / Specialist)"]
    API --> ORCH["Bounded 6-Component Case Orchestrator"]
    ORCH --> IG["Input Guardrails (Scope, Auth, PII, Injection)"]
    ORCH --> RAG["Hybrid RAG (BM25 + Dense Cosine + RRF + Rerank)"]
    RAG --> KB["Versioned Clinical KB (SQLite/PostgreSQL Django Models + Cached Vectors)"]
    ORCH --> LLM["Provider-Independent Explanation Engine (Gemini / Deterministic Fallback)"]
    ORCH --> OG["Output Guardrails (Schema, Citation Traceability, Uncertainty Invariance)"]
    ORCH --> HITL["HITL State Machine & Disagreement Workflow"]
    ORCH --> AUD["Immutable Hash-Chained AnalysisEvent & Decision Replay"]
    API --> MCP["Restricted Read-Only MCP Research Tool Router"]
    MCP --> KB
```

1. **Zero Vector-DB Bloat (SQLite + PostgreSQL Compatible)**: Because both SQLite (dev/CI) and PostgreSQL (`psycopg2`) are supported without `pgvector` extensions in `.venv311`, `KnowledgeDocument`, `DocumentChunk`, and `ChunkEmbedding` use standard Django relational tables with serialized `float32` normalized embeddings cached on disk/DB and exact cosine similarity via NumPy (`O(N)` vectorized dot product across curated clinical passages takes `< 2 ms`). Optional Gemini embedding API (`text-embedding-004`) is supported with an offline deterministic TF-IDF/LSA + char-trigram dense embedder baseline so hybrid retrieval always runs reproducibly offline and in CI.
2. **Bounded Sequential Agentic Pipeline (No LangGraph / No Open Loops)**: Controlled 6-component pipeline (`ContextAssessment`, `EvidenceRetrieval`, `ExplanationGeneration`, `SafetyVerification`, `ClinicianCollaboration`, `AuditRecorder`) executes in a strict DAG with per-step timing, timeouts, and deterministic fail-closed error handling.
3. **Model Invariance Guarantee**: Model findings, raw score, uncertainty, abstention, and critical warnings live in immutable Phase 2 result fields on `Analysis`; Phase 3 Policy/Explanation/Copilot endpoints read them read-only and never overwrite `model_output`.

---

## 3. Sequential Execution Plan & Affected Files

- **Step 2 — Adaptive Context-Policy Engine (`backend/core/imaging_service/adaptive_policy.py`)**:
  - Modes: `focused_review`, `detailed_review`, `teaching`, `specialist_review` (mapped cleanly alongside legacy `quick`/`evidence`/`explain` compatibility).
  - Never infers clinician competence from demographics; outputs structured `PolicyOutput` enforcing consistent findings/uncertainty/abstention/warnings.
- **Step 3 — Knowledge Base & Ingestion (`backend/core/knowledge_service/`)**:
  - Models: `KnowledgeSource`, `KnowledgeDocument`, `DocumentChunk`, `ChunkEmbedding`, `CuratedFeedbackRecord`.
  - Ingestion: PDF (pure-Python stream/zlib text extraction + optional `pypdf` if installed), HTML (`html.parser`), Markdown, plain text, structured JSON metadata; SHA-256 dedup, domain/organization allowlist, freshness tracking, seeding curated open-access WHO/CDC/NICE/PMC research summaries with explicit licensing and URL/DOI provenance.
- **Step 4 — Hybrid RAG & Embeddings (`backend/core/knowledge_service/rag_pipeline.py`)**:
  - Section-aware overlapping chunker, BM25 Okapi scorer, dense cosine retriever + cached embeddings (`embedder.py`), Reciprocal Rank Fusion (`RRF`), cross-term + overlap reranker, relevance cutoff -> structured `EvidencePassage` list or explicit `insufficient_evidence`.
- **Step 5 — Structured LLM Explanation Engine (`backend/core/knowledge_service/explanation_engine.py`)**:
  - Pydantic-validated `StructuredExplanation` schema; `GeminiExplanationAdapter` (when `GEMINI_API_KEY` / `RAG_LLM_PROVIDER=gemini`) + `GroundedFallbackAdapter` (always available, zero hallucination).
- **Step 6 — Responsible AI Guardrails (`backend/core/imaging_service/guardrails.py`)**:
  - Input guardrails (injection patterns, PII redaction check, scope check), Retrieval guardrails (allowlist verification, instruction-injection quarantine), Output guardrails (schema validation, claim-to-citation ID check, uncertainty/abstention preservation, non-treatment enforcement).
- **Step 7 — Clinician Copilot & Bounded Orchestration (`backend/core/imaging_service/copilot.py`, `models.py` `CopilotMessage`)**:
  - Case-scoped Q&A endpoints (`POST /api/analyses/<uuid>/copilot`, `GET /api/analyses/<uuid>/copilot`), sliding conversation window + deterministic summary, citation-linked answers, safe abstention on unsupported/treatment questions, strict `user`/ownership isolation, PII scrubbing before optional external LLM call.
- **Step 8 — HITL State Machine & Disagreement Workflow (`imaging_service/models.py`, `views.py`)**:
  - Controlled transitions (`pending_review`, `under_review`, `accepted`, `corrected`, `rejected`, `additional_review_requested`, `reviewed`, `finalized`), dedicated disagreement recording (`DisagreementRecord`), separate research feedback dataset creation (`CuratedFeedbackRecord`), zero automatic retraining.
- **Step 9 — Decision Replay & Audit Timeline (`imaging_service/replay.py`, `/api/analyses/<uuid>/replay`)**:
  - Reconstructs full chronological trace (model version, quality outcome, uncertainty/abstention, policy version, retrieved evidence IDs, explanation version, guardrail verdicts, clinician interactions, corrections) without exposing private CoT.
- **Step 10 — Restricted Read-Only MCP Tool Router (`backend/core/mcp_tools.py`, `/api/mcp/tools`)**:
  - JSON-RPC / REST tool inspection & execution for allowlisted read-only tools (`search_approved_kb`, `get_evidence_metadata`, `lookup_model_card`, `lookup_evaluation_summary`, `read_case_summary`) with Pydantic input/output schemas, rate limiting, PII stripping, untrusted-data framing, and `AnalysisEvent` audit logging.
- **Step 11 — Complete Frontend Integration (`xraysetu/`)**:
  - Mode switcher (`Focused Review`, `Detailed Review`, `Teaching`, `Specialist Review`) without model rerun, expandable structured explanation cards, interactive Evidence Explorer with clickable citations, backend-connected Clinician Copilot, guardrail alerts, HITL disagreement panel, Decision Replay timeline, and Knowledge Base Administration UI (`/knowledge-base` or integrated workspace + `/result`).
- **Step 12–13 — RAG Evaluation, Property/Safety Tests, Benchmarks & 12 Documentation Deliverables**:
  - Reproducible RAG benchmark (`rag_evaluation.py` + endpoint/dashboard comparison of BM25 vs. Vector vs. Hybrid vs. Hybrid+Rerank), comprehensive unit + invariant + security tests, full Django & Next.js test/build runs, and all 12 Phase 3 docs with Mermaid diagrams.

---

## 4. Mandatory Acceptance Criteria Checklist

- [ ] Phase 1 & Phase 2 capabilities and 93 backend / 53 frontend tests remain passing.
- [ ] All 4 assistance modes alter layout/depth/terminology via backend `ContextPolicyEngine` without changing underlying findings, uncertainty, or abstention.
- [ ] Knowledge base stores verifiable, allowlisted, checksummed documents (no fabricated citations).
- [ ] Hybrid RAG (`BM25 + Dense Vector + RRF + Rerank`) operates end-to-end and explicitly reports `insufficient_evidence` when evidence threshold is unmet.
- [ ] Guardrails block prompt injection, unallowlisted sources, uncited claims, and treatment prescriptions.
- [ ] Copilot is strictly case-scoped (`403/404` for unauthorized users) with persisted history & summarization.
- [ ] HITL state machine supports accept, correct, reject, question, additional review requested, and disagreement tracking preserving original AI output immutably.
- [ ] Decision Replay endpoint & UI reconstruct chronological decisions cleanly.
- [ ] Read-only MCP tool router enforces schema validation, allowlists, rate limits, and auditing.
- [ ] All RAG evaluation metrics & latency benchmarks reflect actual execution measurements.
