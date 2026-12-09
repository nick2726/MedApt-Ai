# MedAdapt AI — Model Benchmark & Technical Provenance Report

## 1. Active Model Provenance & Limitations

From live `ModelLoader.get_metadata()` recorded in `backend/core/phase5_benchmark_report.json`:

- **Model ID**: `bundled-pneumonia-cnn-v1` (`Bundled chest X-ray pneumonia classifier`)
- **Architecture**: `5-block Sequential CNN (Conv2D + BatchNorm + Dropout + MaxPool -> Dense 128 -> Sigmoid)`
- **Input Specification**: `150x150` single-channel grayscale (`preproc-v2.0-gray150-unit`), decision threshold `0.5`
- **SHA-256 Verification**: `4008b9e8d1ab21c526db8da512a03ed3062118441544a793967ee0d906beaa61` (`10,056,196` bytes, verified)
- **Training Provenance Status**: `unknown_bundled_artifact`
- **Clinical Validation Status**: `unvalidated_research_prototype`
- **Key Disclosed Limitations**:
  - Trained at 150x150 grayscale resolution; fine pulmonary structures may be lost during downsampling.
  - Training dataset provenance, demographic distribution, and calibration evidence are unverified.
  - Does not detect COVID-19, tuberculosis, nodules, pneumothorax, effusion, or fractures.
  - Returned scores are uncalibrated raw sigmoid outputs, not calibrated disease prevalence probabilities.

## 2. Sample Reference Image Observations (Unlabelled Assets)

Evaluated across 4 bundled sample chest radiograph PNGs in `backend/core/benchmark_report.json` (carried into `phase5_benchmark_report.json`):

| Sample Asset | Quality Gate State | Raw Sigmoid Score | Uncertainty Level | Predictive Entropy (bits) | XAI Sanity Passed | XAI Cosine Agreement |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `00000001_001.png` | `manual_review_required` | `0.002562` | `low` | `0.002` | `true` | `0.8451` |
| `00000001_002.png` | `technical_checks_passed` | `0.380186` | `high` | `0.9902` | `true` | `0.6305` |
| `00000002_000.png` | `manual_review_required` | `0.008233` | `low` | `0.2018` | `true` | `0.8031` |
| `00000003_000.png` | `technical_checks_passed` | `0.048252` | `low` | `0.2195` | `true` | `0.4930` |

Note: Notice how `00000001_002.png` exhibits high predictive entropy (`0.9902` bits) despite being below `0.5` (`0.380186`), demonstrating uncertainty awareness near ambiguous imaging characteristics.

## 3. Labelled Patient-Level Scientific Evaluation Pipeline

Verified held-out clinical metrics (AUROC, AUPRC, sensitivity, specificity, F1, confusion matrix, Brier score, ECE, and Risk–Coverage curves) are computed strictly on demand when an investigator supplies a patient-level labelled CSV (`patient_id`, `label`, `score`) to `POST /api/evaluation/run`, with automatic patient-level leakage detection (`patientLevelLeakageDetected`). No held-out labelled test set is bundled in the repository, so clinical diagnostic accuracy claims are intentionally withheld (`clinicalEvaluation.status = unavailable`).
