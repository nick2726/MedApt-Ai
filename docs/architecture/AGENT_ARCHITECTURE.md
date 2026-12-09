# Controlled Agentic Orchestration & Case Copilot — MedAdapt AI

Backend module: `backend/core/imaging_service/copilot.py`  
Endpoints: `POST /api/analyses/<uuid:analysis_id>/adapt-mode`, `GET/POST /api/analyses/<uuid:analysis_id>/copilot`

## Bounded 6-Component Sequential Architecture

MedAdapt AI explicitly avoids unrestricted autonomous agent loops or hidden background tool execution. `run_bounded_case_orchestration()` executes a strictly bounded sequential pipeline:

```mermaid
sequenceDiagram
    participant C as Clinician UI
    participant IG as 1. Input Guardrails
    participant RAG as 2. Hybrid RAG + Retrieval Guardrail
    participant CP as 3. ContextPolicyEngine
    participant EXP as 4. Structured Explanation Engine
    participant OG as 5. Output Safety Verification
    participant AUD as 6. CaseCopilotTurn & AnalysisEvent Audit

    C->>IG: Case Query + Context Preferences
    IG-->>C: Block immediately if prompt injection or prescribing request
    IG->>RAG: De-identified Clinical Query
    RAG->>RAG: Verify allowlist, checksums & quarantine directives
    RAG->>CP: Policy Evaluation (Focused / Detailed / Teaching / Specialist)
    CP->>EXP: Grounded Prompts + Policy Sections + Uncertainty State
    EXP->>OG: StructuredExplanation (Pydantic)
    OG-->>EXP: Deterministic Fallback if Hosted LLM fails citation/scope checks
    OG->>AUD: Persist CaseCopilotTurn & Hash-Chained AnalysisEvent
    AUD-->>C: Grounded Response + Source Breakdown + Follow-ups
```

## 12-Factor Agent Principles Applied

- **Explicit State & Structured Outputs**: Every turn returns Pydantic-validated `StructuredExplanation`, `guardrails`, `policy`, and `sourceBreakdown` distinguishing `modelDerived`, `retrievedLiterature`, `educational`, `clinicianAuthored`, and `unsupported`.
- **Controlled Context Window Management**: `execute_case_copilot_turn()` persists strictly case-scoped `CaseCopilotTurn` objects (`_workflow_queryset` ACL prevents cross-user leakage) and maintains a rolling `conversationSummary` across the latest turns.
- **PII Scrubbing Before External Dispatch**: `redact_phi()` strips SSNs, emails, phone numbers, and MRNs before logging or optional external LLM invocation.
