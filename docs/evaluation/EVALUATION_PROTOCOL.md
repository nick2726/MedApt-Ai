# MedAdapt AI — Phase 5 Scientific Evaluation Protocol

## 1. Study Objective & Scope

MedAdapt AI is evaluated as an adaptive clinical decision-support **research prototype** rather than a clinically validated diagnostic device. The Phase 5 protocol is designed to detect **positive, negative, or inconclusive outcomes** without assuming that AI assistance improves diagnostic accuracy or clinician workflow speed.

## 2. Core Measurement Principles

1. **No Synthetic Fabrication**: Zero participant observations, clinical accuracy metrics, sensitivity/specificity claims, or significance p-values are fabricated when held-out labelled clinical data or real clinician reader sessions are absent.
2. **Abstention Transparency**: Abstained or `indeterminate` predictions are never silently discarded to inflate accuracy. All clinical summaries report both:
   - `accuracyOnAccepted`: Correct accepted predictions divided by non-abstained predictions.
   - `overallAccuracyTreatingAbstentionAsError`: Correct accepted predictions divided by all evaluated labelled cases (`totalEvaluatedCases`), alongside `abstentionRate` and `predictionCoverage`.
3. **Participant Qualification Separation**: Every enrolled participant carries an explicit qualification (`clinician`, `radiologist`, `medical_trainee`, or `usability_simulation`), tracked separately in `experiment_metrics` so UX testing with non-clinicians is never conflated with clinical reader performance.
4. **Blinded Reference Labels**: `ResearchStudyCase.reference_label` is strictly omitted from all participant session endpoints (`GET /api/research/sessions/<id>`, `/adapt-mode`, `/copilot`).
5. **Immutable Original AI Findings & Audit Logs**: Raw model outputs (`rawScore`), MC Dropout uncertainty, and abstention decisions cannot be altered by UI mode switches or clinician disagreement submissions. Completed `ConditionSession` rows reject duplicate modification with `HTTP 409 Conflict` unless explicitly amended by a manager with an `ExperimentAuditEvent` reason.

## 3. Research Questions

- **RQ1 (Diagnostic Collaboration)**: How do accuracy (accepted & overall), sensitivity, specificity, and selective risk compare across `human_only`, `ai_only`, `static_ai`, `adaptive_no_rag`, and `adaptive_ai`?
- **RQ2 (Automation Bias & Error Recovery)**: Does adaptive uncertainty/evidence presentation reduce automation bias when AI outputs are wrong and improve appropriate override rates?
- **RQ3 (Adaptive Policy Invariants)**: Does `ContextPolicyEngine` meaningfully adapt presentation structure across modes while preserving all 6 safety invariants?
- **RQ4 (RAG Grounding & Guardrails)**: What are retrieval Precision@K, Recall@K, MRR, NDCG, citation correctness, unsupported claim rates, and appropriate abstention across `bm25`, `vector`, `hybrid`, and `hybrid_rerank`?
- **RQ5 (Safety & Latency)**: What percentage of 17 adversarial and runtime failure scenarios are safely contained, and what are real CPU latencies, memory footprints, and projected daily costs?

## 4. Informed Consent & Governance

Enrollment via `POST /api/research/experiments/<id>/participants` mandates explicit `consentRecorded: true` with timestamped persistence (`consent_timestamp`) and uses pseudonymous participant identifiers (`pseudonymous_id`). No autonomous retraining runs on study or clinical disagreement records (`autoRetrainingEnabled: false`).
