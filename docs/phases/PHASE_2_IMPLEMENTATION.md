# Phase 2 Implementation — MedAdapt AI

## Executive Summary

Phase 2 transforms MedAdapt AI from an unguarded binary chest X-ray prototype into an **artifact-verified, quality-gated, uncertainty-aware, and explainable** clinical research prototype without altering its non-diagnostic decision-support boundary or breaking Phase 1 security controls.

> [!IMPORTANT]
> **Clinical Provenance Boundary:** No external labelled patient-level dataset (such as RSNA Pneumonia, NIH ChestX-ray14, or CheXpert) is bundled in this repository. Consequently, all system latency, memory, quality-screening, uncertainty, and XAI sanity measurements are real observations on the bundled artifact and 4 sample chest radiographs, while clinical classification accuracy and probability calibration remain explicitly reported as **`unavailable`** until an approved labelled dataset is evaluated.

## Phase 2 Architecture Summary

```mermaid
flowchart LR
    U["Upload & Vitals"] --> Q["Stage 1-3: ScanQualityGuardian"]
    Q -->|Failed / Unsupported| R1["Abstain & Block Inference"]
    Q -->|Passed / Needs Review| P["Stage 4: Versioned Preprocessing (150x150 L)"]
    P --> M["Stage 5: Verified CNN Inference"]
    M --> C["Stage 6: Calibration Check"]
    M --> E["Stage 7: MC Dropout & Entropy"]
    C --> A["Stage 8: 7-State Abstention Policy"]
    E --> A
    A -->|Uncertain Finding| W["Withhold Binary Prediction -> Indeterminate"]
    A -->|Analysis Available / Review| X["Stage 9: XAI Bundle & Sanity Checks"]
    W --> X
    X --> DB["Stage 10-12: Structured Response, Audit Trail & Review Queue"]
```

## Delivered Subsystems

| Subsystem | Key Modules | Key Behavior |
|---|---|---|
| **Model Integrity & Registry** | `backend/core/imaging_service/model/model_registry.py`, `model_loader.py`, `experiments.py` | Enforces SHA-256 checksum (`4008b9e8d1ab21c5...`), zero-tensor startup warmup, thread-safe `RLock` singleton caching, and defines reproducible candidate transfer-learning architectures (`densenet121_224`, `efficientnet_b0_224`, `resnet50_224`). |
| **Versioned Preprocessing** | `backend/core/imaging_service/model/preprocessing.py` | EXIF orientation transpose, grayscale/RGB conversion, bilinear resizing (`150x150` default), float32 `[0, 1]` normalization, finite-tensor assertion (`preproc-v2.0-gray150-unit`). |
| **Scan Quality Guardian** | `backend/core/imaging_service/quality_guardian.py`, `quality_gate.py` | 4-stage screening (Technical, Quality, Heuristic Domain, Decision Engine) outputting 6 structured states (`technical_checks_passed`, `quality_concerns_detected`, `insufficient_image_quality`, `unsupported_input`, `assessment_inconclusive`, `manual_review_required`). |
| **Calibration & Uncertainty** | `backend/core/imaging_service/model/calibration.py`, `uncertainty.py` | Evaluates Temperature Scaling, Platt Scaling, and Isotonic Regression; computes 12-sample MC Dropout with `BatchNormalization` frozen (`training=False`), Shannon binary entropy, mutual information, and 7-state abstention policy. |
| **Explainable AI** | `backend/core/imaging_service/model/localization.py`, `xraysetu/components/ui/HeatmapViewer.tsx` | Pre-sigmoid predicted-class logit Grad-CAM, Grad-CAM++, batched Occlusion sensitivity, batched Integrated Gradients, sanity & cross-method cosine agreement checks, and interactive side-by-side comparison UI. |
| **12-Stage Unified Pipeline** | `backend/core/imaging_service/pipeline.py`, `views.py` | Deterministic orchestration with per-stage millisecond timings, zero-copy decoded bytes reuse, and structured Phase 2 API schema (`rawScore`, `calibration`, `uncertainty`, `abstention`, `stageTimingsMs`, `supportedInputStatus`). |
| **Scientific Evaluation & Benchmarks** | `backend/core/evaluation_suite.py`, `benchmark.py`, `imaging_service/evaluation_views.py`, `xraysetu/app/evaluation/page.tsx` | Computes ROC, PR, calibration bins, ECE, Brier score, risk-coverage selective accuracy curves, subgroup fairness, and CSV/JSON evaluation upload; separates real telemetry from unavailable clinical metrics. |

## Related Phase 2 Documentation

- [AI_ARCHITECTURE.md](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/AI_ARCHITECTURE.md)
- [MODEL_CARD.md](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/MODEL_CARD.md)
- [DATASET_CARD.md](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/DATASET_CARD.md)
- [SCAN_QUALITY_ENGINE.md](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/SCAN_QUALITY_ENGINE.md)
- [UNCERTAINTY_ENGINE.md](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/UNCERTAINTY_ENGINE.md)
- [EXPLAINABLE_AI.md](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/EXPLAINABLE_AI.md)
- [MODEL_EVALUATION.md](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/MODEL_EVALUATION.md)
- [AI_SAFETY.md](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/AI_SAFETY.md)
- [FAILURE_ANALYSIS.md](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/FAILURE_ANALYSIS.md)
- [BENCHMARK_RESULTS.md](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/BENCHMARK_RESULTS.md)
- [PHASE_2_VERIFICATION.md](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/PHASE_2_VERIFICATION.md)
