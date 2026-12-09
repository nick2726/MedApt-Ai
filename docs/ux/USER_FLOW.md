# End-to-End Clinical & Hackathon User Flows — MedAdapt AI

## 1. System Navigation & Primary Clinician Flow

All routes share [`AppShell.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/components/layout/AppShell.tsx), providing a collapsible desktop sidebar (`medadapt_sidebar_collapsed`), responsive mobile drawer, breadcrumbs, authenticated role indicator, global case UUID search (`Jump to case UUID…`), skip-to-content (`#main-content`), and persistent Light/Dark theme switch.

```mermaid
flowchart TD
    Home["/ Overview Landing"] --> AuthChoice{Authenticated Session?}
    Home --> Demo["/demo 8-Scenario Hackathon Sandbox"]
    AuthChoice -- "No" --> Login["/login Cookie + CSRF Auth"]
    Login --> Analyze["/analyze 4-Step Intake"]
    AuthChoice -- "Yes" --> Analyze
    Analyze --> Dicom["Local DICOM Inspection (PHI Group 0x0010 Stripped)"]
    Analyze --> Vitals["Clinical Context + Patient Vitals Form"]
    Vitals --> Submit["POST /api/analyze/ Unified Backend Pipeline"]
    Submit --> QualityGate{Quality Gate Passed?}
    QualityGate -- "No (Failed)" --> RetryRecovery["/analyze Recovery Actions (Edit Vitals / Change Scan / Retry)"]
    QualityGate -- "Passed or Override" --> Result["/result 3-Panel Workstation"]
    Result --> Replay["Decision Replay + Audit Chain Verify"]
    Result --> Queue["/review-queue Case Library & Workflow"]
    Result --> KB["/knowledge-base Curated RAG Corpus"]
    Result --> Eval["/evaluation Provenance & Benchmarks"]
```

## 2. Workstation Inspection & Human-in-the-Loop Flow

```mermaid
sequenceDiagram
    participant C as Clinician
    participant UI as Workstation (/result)
    participant API as Django Backend

    C->>UI: Open /result?analysisId=<uuid>
    UI->>API: GET /api/analyses/<id> & /audit-verify
    API-->>UI: Normalized findings, quality, uncertainty, policy, RAG citations
    C->>UI: Switch Assistance Mode Tab (e.g., Teaching)
    UI->>API: POST /api/analyses/<id>/adapt-mode
    API-->>UI: Updated presentation policy (rawScore invariant)
    C->>UI: Ask Case Copilot / Inspect Evidence Citations
    UI->>API: POST /api/analyses/<id>/copilot
    API-->>UI: Guardrail-checked response or insufficient-evidence refusal
    C->>UI: Record Agreement or Disagreement Revision
    UI->>API: POST /api/analyses/<id>/disagreements
    API-->>UI: Persisted clinician record alongside read-only AI output
    C->>UI: Inspect Timeline or Export JSON
    UI->>API: GET /api/analyses/<id>/replay
    API-->>UI: Sequential hash-chained events & metadata
```

## 3. Case Library & Research Analytics Flows

- **Case Library (`/review-queue`)**: Filters via quick queue categories (`All`, `Pending`, `Uncertain`, `Quality failed`, `Disagree`, `Additional review`), free-text search, priority/date sorting, model-version filter, paginated `limit=25` fetching, and one-click CSV/JSON export.
- **Research Analytics (`/evaluation`)**: Combines active model provenance (`GET /api/evaluation/summary`), hybrid RAG retrieval benchmarks (`GET /api/knowledge/evaluate`), clinician feedback governance (`GET /api/feedback-dataset` with `autoRetrainingEnabled: false`), and on-demand patient-level CSV evaluation (`POST /api/evaluation/run`).
