# Scientific Evaluation Framework — MedAdapt AI

Backend modules: `backend/core/evaluation_metrics.py`, `backend/core/evaluation_suite.py`, `backend/core/imaging_service/evaluation_views.py`  
Frontend route: `/evaluation` (`xraysetu/app/evaluation/page.tsx`)

## Evaluation Separation Principle

MedAdapt AI strictly separates:
1. **Runtime Telemetry & System Benchmarks** (`GET /api/evaluation/summary`): Always derived from live database `Analysis` records and `backend/core/benchmark_report.json` (model metadata, checksum verification, stage latencies, rejection/abstention rates).
2. **Clinical Classification & Calibration Evaluation** (`POST /api/evaluation/run`): Explicitly reports `status: "unavailable"` until an authenticated clinician or researcher uploads a valid patient-level CSV or JSON dataset containing `patient_id`, binary `label`, and `score` (with both positive and negative cases).

## Supported Metrics & Curves (`evaluate_scientific_suite`)

When valid patient-level evaluation data is supplied:
- **Classification Metrics**: Accuracy, Precision (PPV), Recall / Sensitivity, Specificity, F1, AUROC, AUPRC, False Positive Rate, False Negative Rate, Confusion Matrix (`tn`, `fp`, `fn`, `tp`), plus 95% patient-cluster bootstrap confidence intervals.
- **Calibration Analysis**: 10-bin calibration reliability curve (`calibration_bins`), Expected Calibration Error (`expectedCalibrationError`), and Brier score.
- **Selective Prediction & Uncertainty Utility**: Risk-coverage curve across margin thresholds (`0.00` to `0.45`), measuring coverage, abstention rate, and selective accuracy as uncertain cases are deferred.
- **Error & Subgroup Audit**: Top false positives and false negatives ranked by severity (`patient_id`, `label`, `score` only — zero PHI), quality-gate confusion matrix if quality labels are supplied, optional subgroup metrics (`subgroupColumn`), and zero patient-leakage verification (`patientLevelLeakageDetected`).

## API Endpoints

| Endpoint | Method | Auth | Behavior |
|---|---|---|---|
| `/api/evaluation/summary` | `GET` | `CookieJWTAuthentication` + `IsAuthenticated` | Returns verified model metadata, runtime DB telemetry, `benchmark_report.json`, and `clinicalEvaluation.status = 'unavailable'`. |
| `/api/evaluation/run` | `POST` | `CookieJWTAuthentication` + CSRF | Accepts UTF-8 CSV (`<= 5 MB`) or JSON `rows`; returns 400 on missing/single-class/invalid inputs or 200 with full scientific metrics & curve arrays. |
