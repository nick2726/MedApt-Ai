# Model Card — MedAdapt AI Bundled Pneumonia Classifier

## Model Details

| Attribute | Verified Value |
|---|---|
| **Model ID** | `bundled-pneumonia-cnn-v1` |
| **Model Name** | Bundled chest X-ray pneumonia classifier |
| **Artifact Path** | `backend/core/imaging_service/model/pneumonia_model.keras` |
| **Artifact Size** | `10,056,196` bytes (`~9.59 MB`) |
| **SHA-256 Digest** | `4008b9e8d1ab21c526db8da512a03ed3062118441544a793967ee0d906beaa61` |
| **Version Tag** | `sha256:4008b9e8d1ab21c5` |
| **Architecture** | 5-block Sequential CNN (`Conv2D(32)->BN->MaxPool -> Conv2D(64)->Drop(0.1)->BN->MaxPool -> Conv2D(64)->BN->MaxPool -> Conv2D(128)->Drop(0.2)->BN->MaxPool -> Conv2D(256)->Drop(0.2)->BN->MaxPool -> Flatten -> Dense(128,relu)->Drop(0.2) -> Dense(1,sigmoid)`) |
| **Parameters** | `2,491,716` total (`1,245,313` trainable, `1,088` non-trainable, `1,245,315` optimizer state) |
| **Input Contract** | `(None, 150, 150, 1)`, float32 scaled to `[0, 1]`, grayscale (`L`), EXIF-transposed (`preproc-v2.0-gray150-unit`) |
| **Output Contract** | Scalar sigmoid score `rawScore` in `[0, 1]`; uncalibrated |
| **Training Provenance** | `unknown_bundled_artifact` (dataset split, demographics, and label criteria unverified) |
| **Validation Status** | `unvalidated_research_prototype` (do NOT use for standalone diagnosis or treatment) |

## Intended Scope & Limitations

- **Supported Task**: Single-target binary pneumonia screening signal on frontal chest radiographs for technical research demonstration.
- **Unsupported Conditions**: Does **not** classify COVID-19, tuberculosis, nodules, pleural effusion, pneumothorax, cardiomegaly, or rib fractures.
- **Resolution Ceiling**: Fixed `150x150` grayscale input can obscure small opacities, hilar details, or early interstitial patterns.
- **Score Semantics**: `rawScore` is an uncalibrated sigmoid score. Runtime `calibration.status` remains `"unavailable"` unless a validated calibration artifact is supplied.

## Candidate Architecture Roadmap (`experiments.py`)

`backend/core/imaging_service/model/experiments.py` defines reproducible transfer-learning builder baselines for future Phase 2/3 training on approved `patient_id`-grouped datasets:
- `custom_cnn_150` (`150x150x1` baseline)
- `densenet121_224` (`224x224x3` DenseNet121 backbone)
- `efficientnet_b0_224` (`224x224x3` EfficientNetB0 backbone)
- `resnet50_224` (`224x224x3` ResNet50 backbone)

## Governance & Safety Controls

- Artifact checksum verification is enforced at model load time (`ModelLoader.load_model()`).
- Pre-inference quality and heuristic domain screening (`ScanQualityGuardian`).
- 12-sample MC Dropout + entropy estimation + 7-state abstention policy (`evaluation_abstention_policy`).
- Full immutable audit trail (`Analysis`, `AnalysisEvent`) and mandatory human review queue (`humanReviewRequired: true`).
