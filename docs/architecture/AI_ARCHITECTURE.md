# AI System Architecture — MedAdapt AI (Phase 2)

## End-to-End 12-Stage Inference & Governance Pipeline

`UnifiedInferencePipeline.run()` in `backend/core/imaging_service/pipeline.py` orchestrates all stages deterministically, records per-stage execution times (`timingsMs`), and enforces fail-closed contracts so unsupported or degraded inputs never enter downstream scoring silently.

```mermaid
flowchart TD
    S1["Stage 1: File & Magic-Byte Validation"] --> S2["Stage 2: Image Quality Heuristics"]
    S2 --> S3["Stage 3: Domain & OOD Screening"]
    S3 -->|"inferenceAllowed = false"| AB1["Abstain: unsuitable_image / ood_input"]
    S3 -->|"inferenceAllowed = true"| S4["Stage 4: Versioned Preprocessing (150x150x1 float32)"]
    S4 --> S5["Stage 5: Checksum-Verified CNN Inference"]
    S5 --> S6["Stage 6: Calibration Check (Explicit unavailable if uncalibrated)"]
    S5 --> S7["Stage 7: MC Dropout & Predictive Entropy (12 samples)"]
    S6 --> S8["Stage 8: 7-State Abstention Policy Engine"]
    S7 --> S8
    S8 --> S9["Stage 9: XAI Bundle (Grad-CAM, Grad-CAM++, Occlusion, IG)"]
    S9 --> S10["Stage 10: Structured API Response Assembly"]
    S10 --> S11["Stage 11: Audit Persistence (Analysis & AnalysisEvent)"]
    S11 --> S12["Stage 12: Clinician Review Queue & Human Decision Authority"]
```

## Module Contracts & Responsibilities

| Stage | Module | Primary Function / Class | Key Output Contract |
|---|---|---|---|
| **1–3** | `imaging_service/quality_guardian.py` | `ScanQualityGuardian.evaluate(image_file)` | `status`, `decisionState`, `inferenceAllowed`, `humanReviewRequired`, `issues`, `metrics`, `checks`, `methodology`, `limitations` |
| **4** | `imaging_service/model/preprocessing.py` | `preprocess_image_bytes(payload)` | `PreprocessedImage(tensor=(1,150,150,1), preprocessing_version, stats)` |
| **5** | `imaging_service/model/model_loader.py`, `model_predict.py` | `ModelLoader.get_instance()`, `predict_from_tensor()` | Checksum-verified Keras model output: `rawScore`, `hasPneumonia`, `scoreType='uncalibrated_model_score'`, `modelVersion` |
| **6** | `imaging_service/model/calibration.py` | `apply_runtime_calibration(raw_score)` | `CalibrationResult(status='calibrated' | 'unavailable', method, calibratedProbability, rawScore, artifactId, message)` |
| **7** | `imaging_service/model/uncertainty.py` | `estimate_uncertainty(model, model_input, score)` | `predictiveEntropy`, `expectedEntropy`, `mutualInformation`, `epistemicStd`, `decisionBoundaryMargin`, `uncertaintyLevel` |
| **8** | `imaging_service/model/uncertainty.py` | `evaluate_abstention_policy(...)` | `abstained`, `policyState` (7 explicit states), `reasons`, `humanReviewRequired`, `recommendedAction` |
| **9** | `imaging_service/model/localization.py` | `generate_grad_cam(...)` | `status`, `heatmapUrl`, `artifacts` (`grad_cam`, `grad_cam_plus`, `occlusion`, `integrated_gradients`), `sanityCheck`, `limitations` |
| **10–12** | `imaging_service/views.py`, `models.py` | `_run_imaging_pipeline()`, `_record_analysis()` | Persists `Analysis` + `AnalysisEvent` audit rows; exposes normalized contract to `/result` and `/review-queue` |

## Model Lifecycle & Concurrency Safety

- **Startup & Lazy Singleton (`ModelLoader`)**: Uses double-checked locking with `threading.Lock()` for singleton instantiation and `threading.RLock()` around model loading/verification.
- **Artifact Integrity**: Before deserializing `pneumonia_model.keras`, `verify_model_checksum()` hashes the file via SHA-256 and checks against `4008b9e8d1ab21c526db8da512a03ed3062118441544a793967ee0d906beaa61` (`XRAY_MODEL_EXPECTED_SHA256`), raising `ModelIntegrityError` -> HTTP `503` + audited `analysis_error` on mismatch or missing file.
- **Zero-Tensor Warmup**: Upon initial load, runs `model(tf.zeros((1, 150, 150, 1)), training=False)` inside the loader lock so concurrent HTTP requests do not race during Keras 3 graph initialization.
- **Windows TF / SciPy DLL Order Guard**: Because importing `scipy` or `scikit-learn` before `tensorflow` on Windows triggers `_pywrap_tensorflow_internal` DLL initialization failure, `calibration.py`, `evaluation_metrics.py`, and `evaluation_suite.py` invoke `_ensure_windows_dll_order()` prior to lazy SciPy/sklearn imports.

## Frontend Integration

- `xraysetu/utils/analysisAdapter.ts` (`normalizeAnalysisResult`) normalizes both nested persisted `model_output` objects and live `/api/diagnosis/multimodal` responses into strict TypeScript interfaces (`CalibrationInfo`, `UncertaintyInfo`, `AbstentionInfo`, `AttributionArtifact`).
- `xraysetu/app/result/page.tsx` displays raw uncalibrated scores separately from uncertainty, calibration status, abstention banners (`abstained=true`), and multi-method XAI attribution views.
- `xraysetu/app/evaluation/page.tsx` connects to `GET /api/evaluation/summary` and `POST /api/evaluation/run` (authenticated via HttpOnly JWT + CSRF) to visualize measured system telemetry separately from uploaded patient-level evaluation curves.
