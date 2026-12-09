# Phase 5 Implementation Plan — MedAdapt AI

## 1. Existing Implementation Audit Summary

| Component / Capability | Current State (Phases 1–4) | Phase 5 Gap / Action |
|---|---|---|
| **Model & Pipeline** (`model_loader.py`, `pipeline.py`, `uncertainty.py`, `localization.py`) | Verified SHA-256 CNN (`bundled-pneumonia-cnn-v1`), `ScanQualityGuardian`, 12-pass MC Dropout, deterministic abstention, 4-method XAI (`Grad-CAM`, `Grad-CAM++`, `Occlusion`, `Integrated Gradients`). | Add abstention-aware clinical evaluation metrics (balanced accuracy, overall vs accepted accuracy, prediction coverage, selective risk) & automated `AI Only` condition B runner. |
| **Evaluation Infrastructure** (`models.py`, `evaluation_views.py`, `evaluation_suite.py`) | `EvaluationCase` / `EvaluationDecision` support basic 3-arm logging; CSV evaluation computes AUROC/AUPRC/ECE/ROC/PR curves. | Missing 4-condition experiment management (`human_only`, `ai_only`, `static_ai`, `adaptive_ai`, `adaptive_no_rag`), pseudonymous enrollment, counterbalanced randomization, reference-label blinding, SUS/NASA-TLX workload instruments, Human-AI collaboration metrics, and paired statistical tests (McNemar, bootstrap CI, effect sizes). |
| **Adaptive Policy Engine** (`adaptive_policy.py`) | Deterministic 4-mode formatting (`focused_review`, `detailed_review`, `teaching`, `specialist_review`). | Missing automated multi-mode/multi-setting adaptive evaluation measuring density, terminology complexity, warning visibility, and 6 formal safety invariants. |
| **RAG Pipeline & Evaluation** (`rag_pipeline.py`, `rag_evaluation.py`) | Hybrid BM25 + dense vector + rerank with 8-question Phase 3 benchmark. | Expand to versioned annotated dataset with applicability limitations & abstention flags, plus multi-`top_k` & chunking ablation benchmark. |
| **Responsible AI Guardrails & Safety** (`guardrails.py`, `copilot.py`) | Input/output guardrails, prompt-injection & prescription blocking, ACLs, immutable `AnalysisEvent` hash chain. | Missing unified 17-scenario automated Safety Benchmark computing pass rate, guardrail rejection rate, false-positive blocks, abstention appropriateness, and recovery rate. |
| **System Performance & Cost** (`benchmark.py`, `benchmark_phase3.py`) | CPU pipeline & Phase 3 RAG timings (`benchmark_report.json`). | Add database query latency, P50/P95/P99 latency stats, memory/CPU snapshots, and configurable `100` / `1,000` / `10,000` daily workload cost/scalability analysis. |
| **Analytics & Workspace UI** (`xraysetu/app/dashboard/analytics/page.tsx`) | Minimal 6-tab analytics dashboard; `/` and `/dashboard` kept clean per Phase 4 redesign. | Add dedicated **4-Condition Evaluation Workspace** (`/dashboard/evaluation-study`), expand Analytics to 7 required tabs (`Overview`, `Model Performance`, `Human-AI Collaboration`, `Adaptive Intelligence`, `RAG Evaluation`, `Safety and Reliability`, `System Performance`), interactive 4-condition judge comparator, and Judge Report export. |

---

## 2. Phase 5 Architecture Overview

```mermaid
flowchart TD
    EXP["research_eval: Experiment Manager & Randomization"] --> SESS["Condition-Gated Session API (Reference Labels Stripped)"]
    SESS --> COND_A["Condition A: Human Only"]
    SESS --> COND_B["Condition B: AI Only Runner"]
    SESS --> COND_C["Condition C: Static AI + Human"]
    SESS --> COND_D["Condition D: Adaptive AI (+ / - RAG)"]
    COND_A & COND_B & COND_C & COND_D --> MET["Metrics & Stats Engine (Clinical, HITL, SUS/TLX, McNemar, Bootstrap CI)"]
    BENCH["CLI: manage.py run_phase5_benchmarks"] --> ADAP["Adaptive Invariant Suite"]
    BENCH --> RAG["RAG Multi-K & Chunking Ablation"]
    BENCH --> SAFE["17-Scenario Responsible AI Safety Suite"]
    BENCH --> PERF["System Latency, DB & Cost Estimator"]
    MET & ADAP & RAG & SAFE & PERF --> TRACK["BenchmarkRun Registry (Seed, Git/Model/Policy Versions, Hardware)"]
    TRACK --> UI["/dashboard/analytics (7 Tabs) & Judge Report Export"]
```

---

## 3. Execution Steps & Acceptance Mapping

1. **Create `research_eval` Django app (`Step 2`)**: Models (`ResearchExperiment`, `ResearchStudyCase`, `ExperimentParticipant`, `ConditionSession`, `ConditionObservation`, `ExperimentAuditEvent`, `BenchmarkRun`) + migrations + strict backend enforcement & reference-label blinding.
2. **Evaluation Metrics & Statistical Engine (`Steps 4, 9`)**: Abstention-aware classification metrics, Human-AI collaboration metrics (agreement, appropriate/inappropriate override, automation bias, error recovery, adaptive benefit, timing), SUS/NASA-TLX aggregation, Wilson/Bootstrap CI, McNemar's test, paired time tests.
3. **Automated Benchmark Suites (`Steps 5–8`)**: `adaptive_eval.py`, `rag_benchmark.py`, `safety_benchmark.py`, `performance_and_cost.py`, and `manage.py run_phase5_benchmarks`.
4. **Frontend Evaluation Study & 7-Tab Analytics (`Steps 3, 10–11`)**: Condition-gated `/dashboard/evaluation-study` workspace, upgraded `/dashboard/analytics` with 7 tabs, 4-condition comparison matrix, experiment/dataset/model filters, and CSV/JSON/Print Research Report export while preserving `/` and `/dashboard` minimalism.
5. **Regression Tests, Real Benchmark Execution & Documentation (`Step 12`)**: Run all backend, frontend, and CLI benchmark suites cleanly and publish all 15 Phase 5 Markdown deliverables grounded strictly in observed outputs.
