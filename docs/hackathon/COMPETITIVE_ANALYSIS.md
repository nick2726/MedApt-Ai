# MedAdapt AI — Competitive Differentiation Analysis

> **Methodology Note**: This comparison evaluates general architectural categories of healthcare AI tools based on publicly documented patterns without making unverified claims about specific commercial products.

## 1. Category Comparison Matrix

| Capability Dimension | Conventional Binary Classifiers | Static Radiology Decision Support | Standalone XAI Heatmap Tools | General Medical Literature Chatbots | **MedAdapt AI (Research Prototype)** |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Context-Aware Presentation Adaptation** | Fixed label/score | Fixed template | Static saliency plot | Unstructured chat text | **4 deterministic modes** (`focused`, `detailed`, `teaching`, `specialist`) |
| **User-Controlled Mode Preferences** | None | Minimal settings | Visualization sliders | Prompt-dependent | **Explicit UI controls** without assuming user competence |
| **Invariant AI Findings Across Views** | N/A | Static only | Static only | LLM re-generates claims | **Guaranteed (`48/48` tested)**: raw score & uncertainty stay immutable |
| **Pre-Inference Quality Screening** | Usually none | Basic dimensions | Assumes valid input | N/A (text-only) | **4-stage Scan Quality Guardian** (format, blur, clipping, RGB domain) |
| **Uncertainty & Abstention Gate** | Raw softmax/sigmoid | Thresholded cutoff | No abstention | Often lacks calibrated refusal | **12-pass MC Dropout entropy + deterministic abstention** |
| **Evidence Provenance & Guardrails** | None | Static PDF links | None | Risk of fabricated citations | **Hybrid BM25+Vector RAG**, allowlist + checksum + output citation check |
| **Human Authority & Disagreement Audit** | Overwrite or ignore | Free-text note | None | Copy-paste only | **Separate `DisagreementRecord` + SHA-256 hash-chained `AnalysisEvent`** |
| **Decision Replay & Crossover Evaluation** | None | Audit logs only | None | Chat history only | **Chronological Decision Replay + 4-condition blinded study framework** |

## 2. Defensible Unique Selling Proposition (USP)

MedAdapt AI's core differentiator is **presentation-layer adaptability strictly decoupled from clinical finding integrity**:
1. A clinician in an emergency triage setting receives a concise, risk-prioritized layout while a trainee receives anatomical terminology and caveats—**from the exact same immutable model score, uncertainty interval, and safety warnings**.
2. Unlike standalone chatbots or black-box classifiers, MedAdapt AI unifies **quality gating → uncertainty abstention → citation-verified RAG → immutable HITL audit replay → reproducible 4-condition crossover evaluation** in one self-hostable stack that operates cleanly even offline without paid external LLM APIs.
