# Dataset Card & Training Provenance — MedAdapt AI

## Current Repository Data Inventory

A full scan of `D:\Techgium` verified:
1. **Training / Validation CSV Datasets**: **None present (`0` files)**. No labelled clinical training, validation, or external test set is distributed with this repository.
2. **Bundled Model Provenance**: `pneumonia_model.keras` is a pre-existing serialized artifact whose original dataset split, site distribution, annotation protocol, and demographic balance cannot be independently verified (`training_provenance_status: "unknown_bundled_artifact"`).
3. **Sample Assets**: Only **4 unlabelled sample chest X-ray PNGs** exist in `xraysetu/assets/x-ray-images/`:
   - `00000001_001.png`
   - `00000001_002.png`
   - `00000002_000.png`
   - `00000003_000.png`
   - These assets are used exclusively for deterministic runtime verification, pipeline latency profiling, quality-screening sanity checks, and XAI visualization inspection. **No diagnostic ground-truth labels are assumed or fabricated for these files.**

## Evaluated External Dataset Compatibility (`experiments.py`)

When authorized institutional/research access is obtained externally, `DATASET_COMPATIBILITY_GUIDE` defines compatibility across three public research datasets:

| Dataset | Access & Licensing | Label Compatibility | Recommended Prototype Scope |
|---|---|---|---|
| **RSNA Pneumonia Detection Challenge** | Kaggle / NIH competition & research terms | Direct binary pneumonia opacity labels (`Target` = 0/1) with `patientId` | Primary binary pneumonia retraining (`224x224`), probability calibration, and patient-level validation |
| **NIH ChestX-ray14** | Public NIH Clinical Center research release (NLP-mined labels; known label noise) | Multi-label `Pneumonia` among 14 labels with `Patient ID` | External domain-shift & non-pneumonia thoracic out-of-distribution stress evaluation |
| **Stanford CheXpert** | Registered academic/research data use agreement | Explicit uncertain `-1` pneumonia labels with patient IDs | Uncertainty threshold calibration, selective risk-coverage validation, and frontal vs. lateral sensitivity |

## Anti-Leakage & Validation Safeguards

`evaluation_metrics.py` (`patient_level_split`, `validate_patient_rows`) and `evaluation_suite.py` (`evaluate_scientific_suite`) enforce:
- Mandatory `patient_id` grouping across `train` / `validation` / `test` partitions so images from the same patient never cross split boundaries (`patientLevelLeakageDetected` check).
- Explicit rejection (`ValueError`) of empty datasets, single-class datasets, or non-finite/out-of-range scores instead of emitting synthetic placeholder metrics.
