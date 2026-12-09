# MedAdapt AI — Comprehensive Judge Q&A Bank

All answers below cite only implemented modules and verified measurements.

## Innovation
- **What makes MedAdapt AI genuinely adaptive?**  
  `ContextPolicyEngine.evaluate()` (`imaging_service/adaptive_policy.py`) adapts section ordering, information density, evidence count, and teaching glossaries across `focused_review`, `detailed_review`, `teaching`, and `specialist_review` while guaranteeing 6 safety invariants (`48/48` combinations verified).
- **Why is that different from existing medical AI?**  
  Conventional classifiers emit one static report regardless of clinician task or urgency; MedAdapt AI separates presentation adaptation from immutable model findings, pairs it with quality gating + MC Dropout abstention + citation-locked RAG + hash-chained HITL replay.

## AI / ML Reliability
- **Why was the current model selected and how is it evaluated?**  
  The bundled `bundled-pneumonia-cnn-v1` (5-block Sequential CNN, `150x150` grayscale) is SHA-256 verified (`sha256:4008b9e8d1ab21c5`) to support repeatable local CPU inference (~63 ms warm, ~2.83 s with Grad-CAM/OC/IG). Because bundled training provenance is unverified (`unknown_bundled_artifact`), we do NOT claim clinical AUROC; `POST /api/evaluation/run` computes patient-level AUROC/AUPRC/ECE/confusion matrix on demand whenever an investigator supplies a labelled CSV.
- **How reliable are its probabilities & OOD handling?**  
  Scores are explicitly labeled **uncalibrated raw sigmoid values**. `ScanQualityGuardian` rejects non-grayscale RGB photos, spoofed magic bytes, and extreme clipped scans pre-inference, while 12-pass MC Dropout triggers `uncertain_finding` abstention when predictive entropy is elevated (verified `0.9902` bits on sample asset `00000001_002.png`). Monochrome non-chest radiographs remain an explicitly documented OOD limitation.

## RAG & Guardrails
- **Why hybrid retrieval + reranking, and how are hallucinations blocked?**  
  `knowledge_service/rag_pipeline.py` fuses lexical BM25 and deterministic dense biomedical vectors (`biomedical-hybrid-dense-v1`) via Reciprocal Rank Fusion and multi-signal reranking, achieving `1.0` citation correctness and `0.0` unsupported claim rate across all tested `top_k` values (`1, 3, 5`). `validate_input_guardrails`, `validate_retrieval_guardrails`, and `validate_output_guardrails` enforce allowlisted domains, chunk SHA-256 checksums, zero-width prompt-injection defense, and strict citation-ID verification.

## Clinical Research Safety
- **What happens when AI is wrong or an external LLM fails?**  
  Clinicians can inspect uncertainty, question Copilot, or submit `override_reject` / `correct` in `DisagreementRecord` without altering original `model_output` or `AnalysisEvent` hash chains. No autonomous retraining runs (`autoRetrainingEnabled: false`). If Gemini API is disabled or unreachable, `GroundedFallbackExplanationAdapter` synthesizes deterministic citation-bounded explanations offline.

## Software Engineering & Business
- **How fast and scalable is it?**  
  Backend DB+RAG+Policy+Guardrail loop operates at sub-25ms–65ms CPU latency (`0.0%` error rate); full imaging CPU pipeline averages `2,828.38 ms` (dominated by 4-method XAI at `2,273.78 ms`). Docker Compose packages PostgreSQL 16 + Gunicorn Django + standalone Next.js 15 with health/readiness probes.
- **Who adopts it and what are the barriers?**  
  Teaching hospitals and medical AI research groups (Stage 2) via institutional/educational licensing. Clinical diagnostic deployment (Stage 4) requires external multi-site dataset validation, probability calibration, and regulatory clearance (CDSCO / FDA CDS / HIPAA / DPDP review).
