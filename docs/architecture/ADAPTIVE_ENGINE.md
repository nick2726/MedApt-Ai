# Adaptive Clinical Intelligence Engine — MedAdapt AI

Backend module: `backend/core/imaging_service/adaptive_policy.py`  
Endpoint: `POST /api/analyses/<uuid:analysis_id>/adapt-mode`

## Purpose & Core Invariants

`ContextPolicyEngine.evaluate()` deterministically adapts presentation density, explanation depth, section ordering, terminology complexity, supporting evidence visibility, and review interface focus strictly from **explicit clinical context and user preferences**, without ever:
- Re-running or altering image-model predictions (`rawScore`, `predictions`)
- Modifying uncertainty measurements (`predictiveEntropy`, `epistemicStd`, `uncertaintyLevel`)
- Weakening or overriding abstention decisions (`abstained`, `policyState`)
- Hiding critical safety warnings (`criticalWarnings`)
- Inferring clinician competence from age, designation, seniority, or demographics (`clinicianCompetenceInferred: false`)

```mermaid
flowchart LR
    CTX["Explicit Clinical Context & Mode Selection"] --> POL["ContextPolicyEngine.evaluate()"]
    INV["Immutable AI Snapshot (rawScore, uncertainty, abstention, warnings)"] --> POL
    EV["Verified Retrieved Citations / insufficient_evidence"] --> POL
    POL --> M1["focused_review (Concise Findings & Urgent Warnings)"]
    POL --> M2["detailed_review (Provenance, Attribution & Evidence Differentials)"]
    POL --> M3["teaching (Terminology, Anatomy & Methodology)"]
    POL --> M4["specialist_review (Telemetry, Latency, Full Evidence & Disputes)"]
```

## Four Assistance Modes (`CONTEXT_POLICY_VERSION = "policy-v3.0-deterministic"`)

| Canonical Mode | Legacy Alias | Density & Depth | Core Sections Emitted |
|---|---|---|---|
| `focused_review` | `quick` | `concise` / `concise` | `conciseFindings`, `essentialWarnings`, `keyUncertainty`, `supportingEvidence` (`<= 2`), `outstandingReviewRequirements` |
| `detailed_review` | `evidence` | `expanded` / `detailed` | `expandedFindings`, `scoreProvenance`, `imageAttribution`, `supportingEvidence` (`<= 4`), `alternativeInterpretations` (evidence-bounded), `modelLimitations` |
| `teaching` | `explain` | `educational` / `explanatory` | `conciseFindings`, `medicalTerminology` (`TERMINOLOGY_GLOSSARY`), `anatomyAndConcepts`, `modelMethodology`, `educationalEvidence` (`<= 3`), `limitations` |
| `specialist_review` | — | `comprehensive_technical` / `full_provenance` | `essentialWarnings`, `technicalModelMetadata` (`stageTimingsMs`, checksum, calibration), `detailedUncertainty`, `fullEvidenceProvenance`, `reviewHistory`, `disagreementRecords` |

When `urgency == "stat"`, `focused_review` promotes `outstanding_review` and `safety_warnings` to the top of `presentationOrder`.
