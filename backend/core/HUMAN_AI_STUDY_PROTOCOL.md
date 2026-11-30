# Human, AI, and Clinician-AI Study Protocol

This protocol is a design document only. No study results are claimed.

## Arms

- **Human-only:** clinician reviews the case without model output.
- **AI-only:** the model produces its score under a fixed protocol; no clinician decision is attributed to this arm.
- **Clinician-AI:** clinician reviews the model output and records an independent final decision.

## Required records

For each de-identified case, record the case identifier, reviewer identifier, protocol version, arm, decision, time to decision, optional explicitly entered certainty, disagreements, corrections, overrides, and reason for disagreement. Override rate must use an explicit structured `overrode_ai` boolean; human-AI agreement must use paired structured `human_decision` and `ai_decision` values. Do not infer expertise or certainty from job title or demographic attributes.

## Analysis plan

Pre-register the primary endpoint, reference standard, inclusion criteria, exclusion criteria, patient-level split, stopping rules, and handling of missing data. Report performance, time-to-decision, override rate, human-AI agreement, disagreement rate, and confidence intervals. The implementation reports these metrics only from explicit structured records; it does not infer them from free text. Do not present a clinician-AI benefit claim without a completed study and appropriate statistical analysis.
