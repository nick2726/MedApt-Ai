# MedAdapt AI — 10-Slide Hackathon Presentation Outline

### Slide 1: MedAdapt AI — Vision & Problem Statement
- **Content**: Adaptive clinical imaging decision-support prototype; solves the one-size-fits-all static AI gap without compromising human clinical authority.
- **Visual**: Landing page hero (`/`) + Core Problem diagram from `MedAdapt-AI.pdf`.
- **Evidence**: `xraysetu/app/page.tsx`, `MedAdapt_AI_TECHgium_Final.pdf`.
- **Speaker Notes**: Clinicians in triage vs training vs audit need different presentation depth—not a generic static popup.

### Slide 2: Limitations of Conventional Medical Imaging AI
- **Content**: Identical outputs across all settings; opaque uncalibrated probabilities; lack of pre-inference quality gates; automation bias risk.
- **Visual**: Static vs Adaptive workflow comparison table (`COMPETITIVE_ANALYSIS.md`).
- **Evidence**: `COMPETITIVE_ANALYSIS.md`, `PROBLEMS` in `MedAdapt_AI_TECHgium_Final.pdf`.

### Slide 3: Proposed Solution & Value Proposition
- **Content**: Decouple immutable clinical model findings from context-adaptive presentation (`Focused`, `Detailed`, `Teaching`, `Specialist`), grounded in literature citations and backed by audit replay.
- **Visual**: Architecture overview flowchart (`ARCHITECTURE.md`).
- **Evidence**: `imaging_service/adaptive_policy.py`.

### Slide 4: Adaptive Clinical Intelligence Engine
- **Content**: `ContextPolicyEngine` (`policy-v3.0-deterministic`) adapts section order, word density (`62` to `176` words), glossary depth (`3` terms in Teaching), and evidence depth while enforcing 6 invariant safety rules.
- **Visual**: Mode comparison bar chart (`/dashboard/analytics` → Adaptive tab).
- **Evidence**: `research_eval/adaptive_eval.py` (**`48/48` invariants passed in `2.35 ms`**).

### Slide 5: Technical Architecture & AI Pipeline
- **Content**: Next.js 15 + Django 5.2 DRF + PostgreSQL 16 + Quality Guardian + SHA-256 CNN (`150x150` grayscale) + 12-pass MC Dropout + Grad-CAM + Hybrid RAG.
- **Visual**: End-to-end system diagram (`ARCHITECTURE.md`).
- **Evidence**: `imaging_service/pipeline.py`, `knowledge_service/rag_pipeline.py`.

### Slide 6: Responsible AI, Uncertainty & Human Oversight
- **Content**: Uncalibrated score disclosure, deterministic abstention (`uncertain_finding`, `quality_rejected`), RAG input/retrieval/output guardrails, immutable HITL disagreement records, and SHA-256 hash-chained decision replay.
- **Visual**: Scenarios 03, 04, 06, 07 in `/demo`.
- **Evidence**: `imaging_service/guardrails.py`, `models.py` (`verify_chain`).

### Slide 7: Working Prototype Demonstration
- **Content**: Live clinical flow (`/` → `/dashboard` → `/dashboard/analysis/new` → `/dashboard/cases/[id]` → `/dashboard/analytics`) + isolated `/demo` showcase with 8 interactive scenarios.
- **Visual**: Live Playwright screenshots captured from the running app.
- **Verification Needed**: Live walkthrough verified in Step 12.

### Slide 8: Verified Benchmark & Safety Evaluation Results
- **Content**: `48/48` adaptive invariants; 12-query RAG multi-`top_k` ablation (`1.0` citation accuracy, `0.0` unsupported claims); 17-scenario safety audit (`0.0%` false-positive guardrail blocks); CPU telemetry (`2.83s` imaging mean, sub-`30ms` RAG). Explicitly notes pending held-out clinical CSV and multi-clinician reader trials.
- **Visual**: `BENCHMARK_RESULTS.md` metrics + 7-tab Analytics screenshot.
- **Verification**: Re-verified after final edits via `run_phase5_benchmarks`.

### Slide 9: Business Viability & Commercialization Roadmap
- **Content**: Stage 1 (Research/Hackathon prototype) → Stage 2 (Academic/Teaching hospital subscriptions) → Stage 3 (Institutional external validation & calibration) → Stage 4 (Regulatory clearance & PACS integration). Interactive ROI calculator on `/demo`.
- **Visual**: Stage roadmap + ROI calculator screenshot.
- **Claims Boundary**: Explicitly states prototype has no regulatory approval or validated clinical ROI yet.

### Slide 10: Competitive Differentiation & Conclusion
- **Content**: Unique combination of presentation adaptability + invariant findings + quality/uncertainty abstention + citation-locked RAG + 4-condition crossover study engine.
- **Visual**: Category comparison matrix (`COMPETITIVE_ANALYSIS.md`).
- **Evidence**: Full repository implementation & automated test suite.
