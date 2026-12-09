# MedAdapt AI — Hackathon Judge Demonstration Guide

The standalone demonstration workspace at `/demo` (`xraysetu/app/demo/page.tsx`) provides three isolated judge entry points with zero backend database writes:

1. **8 Interactive Scenarios (`01–08`)**:
   - **01 Standard Analysis**: Uncalibrated CNN score (`0.784`), MC Dropout entropy (`0.482 nats`), Quality Gate pass.
   - **02 Mode Switching (4 Modes)**: Live tab switching across `Focused Review`, `Detailed Review`, `Teaching`, and `Specialist Review` while displaying `Invariant Raw Score = 0.784 Across All Modes`.
   - **03 Scan-Quality Rejection**: Shows pre-inference rejection on clipping (`0.42`) and low sharpness (`11.4`).
   - **04 High-Entropy Abstention**: High MC Dropout entropy (`0.692 nats`) triggers deterministic `indeterminate` abstention.
   - **05 Grounded RAG Citations**: Displays traceable citation cards plus a **Simulate Missing-Evidence Query** refusal toggle.
   - **06 Clinician Disagreement**: Local interactive confirm/disagree/uncertain capture leaving read-only original AI output unchanged.
   - **07 Decision Replay**: Expandable 6-stage chronological event payloads.
   - **08 Measured Phase 5/6 Benchmarks**: Displays verified `48/48` adaptive invariants, `100%` citation grounding, `0.0%` false-positive guardrail blocks, and explicit pending clinical study boundaries.
2. **60-Second Judge Brief**: One-screen executive breakdown of the problem, context-adaptive engine, quality/uncertainty gate, RAG/HITL architecture, and honest prototype boundaries.
3. **ROI & Cost Calculator**: Interactive monthly volume, review-time delta, LLM turn, and hosting assumption calculator grounded in the measured `2.83s` CPU pipeline (`Projections Only`).
4. **Reset Demo**: Resets all scenario, tab, and disagreement inputs cleanly back to `Scenario 01`.
