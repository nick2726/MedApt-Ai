# MedAdapt AI — Experimental Design Specification

## 1. Controlled Multi-Condition Crossover Architecture

Implemented in `backend/core/research_eval/` (`models.py`, `views.py`, `urls.py`) and the frontend workstation (`xraysetu/app/dashboard/evaluation-study/`):

| Arm Code | Label | AI Score & Quality | Grad-CAM | Adaptive Policy (`ContextPolicyEngine`) | Hybrid RAG & Case Copilot | Enforcement Layer |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `human_only` | Condition A: Human Only | Disabled (`null`) | Disabled | Disabled (`403`) | Disabled (`403`) | Backend `_condition_capabilities` + UI |
| `ai_only` | Condition B: AI Only | Automated Pipeline | Automated | Automated | N/A | `POST /run-ai-only` |
| `static_ai` | Condition C: Static AI + Human | Fixed Summary | Shown if available | Disabled (`403`) | Disabled (`403`) | Backend `session_adapt_mode` & `session_copilot` return `403` |
| `adaptive_no_rag` | Ablation: Adaptive w/o RAG | Shown | Shown | Enabled (`200`) | Disabled (`403` / empty citations) | Backend gating isolates presentation adaptation from RAG |
| `adaptive_ai` | Condition D: Adaptive AI + Human | Shown | Shown | Enabled (`200`) | Enabled (`200`) | Full workflow + RAG guardrails |

## 2. Randomization & Counterbalancing

- **Seeded Determinism**: `ResearchExperiment.random_seed` seeds `random.Random(exp.random_seed)` during `POST /api/research/experiments/<id>/assign` to permute case order reproducibly.
- **Latin-Square Cyclic Counterbalancing**: When `counterbalanced=True`, `ExperimentParticipant.assigned_condition_order` rotates the enabled human arms (`human_arms[shift:] + human_arms[:shift]`) by participant enrollment index to mitigate learning and fatigue carryover effects.

## 3. Data Schema (`research_eval/models.py`)

- `ResearchExperiment`: Stores `protocol_version`, `dataset_version`, `model_version`, `context_policy_version`, `rag_config`, `random_seed`, `conditions_enabled`, and `counterbalanced`.
- `ResearchStudyCase`: De-identified `case_identifier`, optional `analysis` FK, `clinical_summary`, `vitals_snapshot`, `reference_label` (blinded from participants), and `difficulty_tag`.
- `ExperimentParticipant`: Pseudonymous ID, `qualification`, `consent_recorded`, `consent_timestamp`, `assigned_condition_order`.
- `ConditionSession`: Tracks `sequence_index`, `status`, `started_at`, `completed_at`, `first_decision_ms`, `evidence_inspection_ms`, `total_review_ms`, `interaction_count`, and `usability_feedback`.
- `ConditionObservation`: Stores `submitted_finding`, `confidence`, `decision_action` (`independent`, `accept`, `override_reject`, `correct`, `abstain_escalate`), `disagreement_reason`, `review_limitations`, and immutable `ai_snapshot`.
- `ExperimentAuditEvent`: Immutable JSON event trail for creation, enrollment, assignment, completion, and audited amendments.
