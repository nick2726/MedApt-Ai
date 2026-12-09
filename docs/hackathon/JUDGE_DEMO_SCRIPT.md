# MedAdapt AI — 5-Minute Live Judge Demonstration Script

**Goal:** Show Techgium judges in under 5 minutes how MedAdapt AI solves static-AI mismatch cleanly, safely, and reproducibly.

## Pre-Flight Check (Before Judges Arrive)
1. Start backend (`manage.py runserver 127.0.0.1:8000`) and frontend (`npm run dev`), OR open `/demo` directly for an instant, isolated, crash-proof showcase.
2. Confirm `/ready/` returns `{"status": "ready", "knowledgeCorpusDocs": 6}`.

## Step-by-Step Walkthrough (4 Minutes + 1 Minute Q&A Buffer)

1. **0:00–0:45 | Minimal Landing & 60-Second Brief (`/`, `/demo`)**
   - Show the clean landing page (`/`): point out zero visual clutter and clear *"Research prototype only"* framing.
   - Click into `/demo` → **60-Second Judge Brief** to summarize the 4 core pillars.

2. **0:45–1:45 | Adaptive Intelligence Without Prediction Drift (`Scenario 02` or Live Case Workspace)**
   - Switch between `Focused Review`, `Detailed Review`, and `Teaching` modes.
   - **Key Message:** *"Notice how explanation density and educational glossary change cleanly for the workflow—while `rawScore = 0.784`, entropy, and essential safety warnings stay 100% invariant (`48/48` invariants verified)."*

3. **1:45–2:30 | Failure Prevention: Scan Quality Gate & Abstention (`Scenario 03 & 04`)**
   - Show how RGB/corrupted/clipped uploads fail **pre-inference** (`ScanQualityGuardian`) and how high MC Dropout entropy (`0.692` nats) triggers deterministic abstention rather than forcing a binary guess.

4. **2:30–3:15 | Grounded RAG, Guardrails & HITL Disagreement (`Scenario 05–07` or `/dashboard/cases/[id]`)**
   - Toggle **"Simulate Missing-Evidence Query"** to prove refusal when evidence is absent or out of scope.
   - Open **Clinician Disagreement & Decision Replay**: record a disagreement note and expand an `AnalysisEvent` in chronological replay showing the immutable original AI snapshot.

5. **3:15–4:00 | Honest Benchmarks & 4-Condition Evaluation (`/dashboard/analytics`, `/dashboard/evaluation-study`)**
   - Open **Research Analytics** (7 tabs) + **ROI Calculator** (`/demo` → ROI tab).
   - **Key Credibility Statement:** Show exact verified CLI benchmark telemetry (`48/48` adaptive invariants, 12-query RAG ablation, 17-scenario safety audit including honestly detected edge cases) and note that held-out clinical CSV evaluation and multi-clinician crossover enrollment are built and ready without fabricating outcomes.
