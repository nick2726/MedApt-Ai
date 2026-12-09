# AI Safety & Clinical Risk Controls — MedAdapt AI (Phase 2 & Phase 3)

## Non-Diagnostic Governance Boundary

MedAdapt AI is strictly a **non-clinical research prototype** (`clinical_validation_status: "unvalidated_research_prototype"`). All inference, adaptive policy, explanation, and copilot outputs enforce `humanReviewRequired: true` and prohibit autonomous medical diagnoses or prescriptions.

## Phase 2 & Phase 3 Defense-in-Depth Controls

| Threat / Failure Mode | Implemented Defense | Code Location |
|---|---|---|
| **Silent Uncalibrated Clinical Probabilities** | `rawScore` is explicitly typed `uncalibrated_model_score`; `calibration.status` stays `"unavailable"` unless validated on held-out clinical data. | `model/calibration.py`, `views.py`, `analysisAdapter.ts` |
| **Overconfident Errors Near Boundary** | High entropy (`>= 0.85`), elevated MC std (`>= 0.12`), or low margin (`< 0.10`) triggers `uncertain_finding` abstention (`status: "indeterminate"`, `predictions: []`). | `model/uncertainty.py`, `pipeline.py` |
| **Garbage-In / Non-Medical & Corrupt Uploads** | `ScanQualityGuardian` blocks corrupt images, mismatched extensions, `< 128px` inputs, RGB photos, and severe under/overexposure before inference runs. | `quality_guardian.py` |
| **Corrupted Model Artifact Weights** | SHA-256 verification against `4008b9e8d1ab21c5...` halts load (`ModelIntegrityError` -> HTTP `503` + `analysis_error` audit). | `model/model_registry.py`, `model_loader.py` |
| **Context Adaptation Drift or Competence Assumptions** | `ContextPolicyEngine` preserves identical `rawScore`, `uncertainty`, `abstained`, and `criticalWarnings` across all 4 modes without demographic competence inference. | `adaptive_policy.py` |
| **Prompt Injection & Treatment Recommendations** | `validate_input_guardrails` blocks jailbreak overrides and dosing/prescribing queries before RAG/LLM dispatch. | `guardrails.py`, `copilot.py` |
| **Hallucinated Citations & Unverified Literature** | Only allowlisted sources with SHA-256 checksums pass retrieval; `validate_output_guardrails` blocks fabricated IDs or clinical scope overreach and fails safe to deterministic fallback. | `knowledge_service/ingestion.py`, `guardrails.py` |
| **PHI Leakage to External LLMs or Logs** | `redact_phi()` strips SSN, phone, email, and MRN tokens before external dispatch/persistence; `SensitiveDataFilter` redacts log output. | `guardrails.py`, `core/logging_utils.py` |
| **Unauthorized Cross-Case Access & Auto-Retraining** | `_workflow_queryset` scopes cases/copilot/replay strictly to owner/assignee/reviewer; `CuratedFeedbackRecord` stays isolated with `autoRetrainingEnabled: false`. | `views.py`, `phase3_views.py` |
| **Audit Tampering & MCP Write Risk** | `AnalysisEvent` maintains per-case SHA-256 hash chains (`verify_chain`); MCP router exposes strictly allowlisted read-only tools. | `models.py`, `mcp_tools.py` |
