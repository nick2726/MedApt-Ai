# Clinical Evaluation Protocol

Clinical evaluation is currently unavailable because no validated labelled patient-level dataset has been supplied.

No clinical performance, calibration, fairness, or clinician-study metrics may be displayed as project results until such data is available.

## Required dataset

Each row must contain a stable patient identifier, a reference label, the model score, and available metadata such as age group, sex/gender, institution, scanner, site, and technical quality. Multiple images from one patient must never be split across evaluation partitions.

## Required analyses

1. Patient-level train, validation, and test separation.
2. AUROC and AUPRC.
3. Sensitivity, specificity, PPV, NPV, F1, and false-negative rate with confidence intervals.
4. Threshold analysis based only on the validation partition.
5. Calibration curve, Brier score, expected calibration error, and calibration assessment.
6. Subgroup performance and sample sizes.
7. Scanner/site-shift evaluation.
8. Out-of-distribution and image-quality stratification.
9. Bootstrap confidence intervals with a recorded random seed.
10. Independent external validation where possible.

The reusable starting point is `evaluation_metrics.py`. It rejects missing, invalid, or single-class data rather than fabricating results. `evaluate_scores` returns F1, false-negative rate, threshold analysis, calibration bins, descriptive expected calibration error, and bootstrap intervals. `evaluate_quality_gate` requires explicit acceptable/unacceptable quality labels. `aggregate_override_rate` requires a structured boolean `overrode_ai`, and `human_ai_agreement` requires paired structured `human_decision` and `ai_decision` values. These helpers return unavailable errors when their required labelled or structured data is absent.
