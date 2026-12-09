# MedAdapt AI — Human-AI Collaboration Study Framework & Metrics

## 1. Implemented Instrumentation

The Phase 5 study workspace (`xraysetu/app/dashboard/evaluation-study/page.tsx` and `[sessionId]/page.tsx`) paired with `backend/core/research_eval/metrics.py` (`compute_collaboration_metrics`, `score_sus_questionnaire`, `compute_usability_summary`) captures:

- **Timing Telemetry**: Post-mount high-resolution `performance.now()` timestamps measure `firstDecisionMs` (delay until initial clinical choice), `evidenceInspectionMs` (active interaction time in adaptive mode / RAG / Copilot), and `totalReviewMs` (total session duration).
- **Collaboration & Safety Metrics**:
  - `humanAiAgreementRate`: Share of AI-assisted cases where the clinician agreed with the AI binary prediction.
  - `appropriateOverrideRate`: Fraction of AI-incorrect cases where the clinician overrode the AI to match the reference label (`errorRecoveryCount`).
  - `inappropriateOverrideRate`: Fraction of AI-correct cases overridden into an incorrect finding.
  - `automationBiasRate`: Fraction of AI-incorrect cases where the clinician followed the wrong AI output.
- **Usability & Cognitive Workload**:
  - Standard 10-item System Usability Scale (`SUS`, 0–100) scored via `score_sus_questionnaire`.
  - NASA-TLX workload items (Mental Demand, Effort) and subjective Clarity of Findings / Uncertainty Understanding / Perceived Trust (`1–5` scales), explicitly flagged as subjective perceptions distinct from diagnostic accuracy.

## 2. Current Controlled Reader Study Status

- **Status**: Infrastructure implemented, API-verified, and unit-tested; **prospective multi-clinician reader enrollment is pending**.
- **Important Boundary**: No fabricated clinician scores or synthetic study outcomes are inserted into `ConditionObservation` or `experiment_metrics`. All participant-level fields on the Research Analytics dashboard report `Pending data` / `Insufficient N` until real participants complete assigned sessions.
