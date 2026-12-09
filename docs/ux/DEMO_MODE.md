# Interactive Hackathon Demo Mode — MedAdapt AI

The standalone demo workspace at [`xraysetu/app/demo/page.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/app/demo/page.tsx) (`/demo`) enables evaluators and hackathon judges to inspect every core Phase 2–4 safety mechanism in seconds without signing in or writing any records to the backend database.

## 1. Strict Isolation & Transparency Guarantees

- **Zero Server Persistence**: All controls update local React `useState` state only. No `apiRequest` mutations or authentication cookies are invoked.
- **Persistent Top Banner**: Displays `Interactive Hackathon Demo · Synthetic Fixtures · Isolated from Live Database` and a one-click `Reset Demo` action.
- **Explicit Tagging**: Each scenario button is labeled either `Synthetic Fixture` or `Recorded Example`.

## 2. Covered Interactive Scenarios (01–08)

| Scenario | Focus | Interactive Demonstration |
|---|---|---|
| **01. Standard Analysis** | Quality Passed + Raw Score | Displays uncalibrated CNN score (`0.784`), MC Dropout entropy (`0.482 nats`), and mandatory human confirmation gate |
| **02. Mode Switching (4 Modes)** | Context Adaptation | Switches between `Focused Review`, `Detailed Review`, `Teaching`, and `Specialist Review` while proving `Invariant Raw Score = 0.784 Across All Modes` |
| **03. Scan-Quality Rejection** | Pre-Inference Safety | Demonstrates automated halt (`status: quality_failed`) on saturated white clipping (`0.42`) and low sharpness (`11.4`) |
| **04. High-Entropy Abstention** | Uncertainty Engine | Demonstrates deterministic `abstained: true` (`status: indeterminate`) at `0.514 ± 0.148` with `0.692 nats` entropy |
| **05. Grounded RAG Citations** | Evidence & Guardrails | Shows `[REF-CXR-01]` hybrid passage with toggleable `Simulate Missing-Evidence Query` refusal |
| **06. Clinician Disagreement** | HITL Comparison | Allows toggling `agree` / `disagree` / `uncertain` and editing a revision note beside a read-only Original AI card |
| **07. Decision Replay** | Observable Trace | Steps through 6 chronological trace stages (`analysis_created` through `clinician_reviewed`) with expandable JSON payloads |
| **08. Evaluation Summary** | Research Boundaries | Summarizes Hybrid Vector + BM25 architecture, disabled autonomous retraining (`Human-Gated`), and `Phase 5 Pending` prospective validation status |
