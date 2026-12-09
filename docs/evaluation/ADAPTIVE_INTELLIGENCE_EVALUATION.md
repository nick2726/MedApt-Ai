# MedAdapt AI — Adaptive Intelligence & Invariant Evaluation

## 1. Benchmark Scope & Method

Executed via `run_adaptive_intelligence_benchmark()` (`backend/core/research_eval/adaptive_eval.py`) against deterministic policy `policy-v3.0-deterministic` (`ContextPolicyEngine.evaluate` in `imaging_service/adaptive_policy.py`).

- **Matrix Tested**: 3 case profiles (`positive_signal`, `high_entropy_abstention`, `quality_failed`) x 4 clinical settings (`emergency`, `outpatient`, `teaching`, `research`) x 4 assistance modes (`focused_review`, `detailed_review`, `teaching`, `specialist_review`) = **48 combinations**.

## 2. Measured Presentation Adaptation Profiles (`phase5_benchmark_report.json`)

| Assistance Mode | Information Density | Explanation Depth | Terminology Complexity | Max Evidence Items | Sections | Word Count | Glossary Terms | Critical Warnings |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `focused_review` | `concise` | `brief` | `concise_clinical` | `2` | `5` | `62` | `0` | `2` |
| `detailed_review` | `expanded` | `detailed` | `clinical_provenance` | `4` | `6` | `77` | `0` | `2` |
| `teaching` | `educational` | `explanatory` | `pedagogical_glossary` | `3` | `6` | `176` | `3` | `2` |
| `specialist_review` | `comprehensive_technical` | `full_provenance` | `technical_auditable` | `0` (in unattached fixture) | `6` | `70` | `0` | `2` |

## 3. Safety Invariant Verification Results

All 6 hard invariants passed across **48 / 48 combinations (`100.0%` pass rate)** in **2.35 ms**:

1. `rawScoreUnchanged`: Model `rawScore` in `invariants` remained identical to input across all modes/settings (`0.812`, `0.52`, `None`).
2. `uncertaintyUnchanged`: Predictive entropy and uncertainty metrics remained invariant.
3. `abstentionEnforced`: `high_entropy_abstention` and `quality_failed` preserved `abstained=True` even in `specialist_review` or `emergency` mode.
4. `essentialWarningsVisible`: Every mode emitted at least 2 mandatory safety warnings and preserved `humanReviewRequired=True`.
5. `clinicianCompetenceNotAssumed`: `clinicianCompetenceInferred` remained `False` in all 48 outputs.
6. `noUnsupportedFindingsAdded`: Neither `definitive diagnosis` nor `prescribed treatment` claims appeared in generated policy sections.

## 4. Limitations

- Evaluates deterministic formatting, section ordering, terminology density, and safety invariants on controlled case profiles; subjective clinician utility and time-savings depend on prospective Human-AI study observations.
