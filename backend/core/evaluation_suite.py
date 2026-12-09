"""Comprehensive scientific evaluation suite for labelled patient-level data.

Extends ``evaluation_metrics.py`` with accuracy, ROC/PR curves, risk-coverage
curves, confidence histograms, calibration curves, failure-case extraction, and
leakage checks. Never fabricates results without valid labelled input.
"""

from __future__ import annotations

import math
import sys
from typing import Any

from evaluation_metrics import (
    calibration_bins,
    evaluate_quality_gate,
    evaluate_scores,
    evaluate_subgroups,
    patient_level_split,
    validate_patient_rows,
)


def _ensure_tf_before_sklearn_on_windows() -> None:
    if sys.platform == 'win32' and 'tensorflow' not in sys.modules:
        try:
            import tensorflow  # noqa: F401
        except Exception:
            pass


def risk_coverage_curve(labels: list[int], scores: list[float]) -> list[dict[str, Any]]:
    """Compute selective risk and coverage across decision-boundary margins."""
    total = len(labels)
    points = []
    for step in range(0, 10):
        margin = round(step * 0.05, 2)
        selected = [(y, s) for y, s in zip(labels, scores) if abs(s - 0.5) >= margin]
        if not selected:
            points.append({
                'margin': margin,
                'coverage': 0.0,
                'abstentionRate': 1.0,
                'selectiveAccuracy': None,
                'selectiveRisk': None,
                'count': 0,
            })
            continue
        correct = sum(int((s >= 0.5) == y) for y, s in selected)
        acc = correct / len(selected)
        cov = len(selected) / total
        points.append({
            'margin': margin,
            'coverage': round(cov, 4),
            'abstentionRate': round(1.0 - cov, 4),
            'selectiveAccuracy': round(acc, 4),
            'selectiveRisk': round(1.0 - acc, 4),
            'count': len(selected),
        })
    return points


def confidence_histogram(scores: list[float], bins: int = 10) -> list[dict[str, Any]]:
    counts = [0] * bins
    for score in scores:
        idx = min(bins - 1, max(0, int(score * bins)))
        counts[idx] += 1
    return [
        {
            'range': f'{i / bins:.1f}-{(i + 1) / bins:.1f}',
            'lower': round(i / bins, 2),
            'upper': round((i + 1) / bins, 2),
            'count': counts[i],
        }
        for i in range(bins)
    ]


def _downsample_curve(xs, ys, thresholds, max_points: int = 50) -> list[dict[str, float]]:
    n = len(xs)
    if n <= max_points:
        indices = range(n)
    else:
        step = (n - 1) / (max_points - 1)
        indices = sorted({round(i * step) for i in range(max_points)})
    points = []
    for idx in indices:
        t = float(thresholds[idx]) if idx < len(thresholds) else 0.0
        if not math.isfinite(t):
            t = 1.0
        points.append((idx, t))
    return [{'x': round(float(xs[idx]), 4), 'y': round(float(ys[idx]), 4), 'threshold': round(t, 4)} for idx, t in points]


def evaluate_scientific_suite(
    rows: list[dict[str, Any]],
    *,
    patient_column: str = 'patient_id',
    label_column: str = 'label',
    score_column: str = 'score',
    subgroup_column: str | None = None,
    threshold: float = 0.5,
    seed: int = 42,
) -> dict[str, Any]:
    """Compute full classification, calibration, selective-prediction, and curve outputs."""
    _ensure_tf_before_sklearn_on_windows()
    from sklearn.metrics import accuracy_score, precision_recall_curve, roc_curve

    cleaned_rows, patients, labels, scores = validate_patient_rows(
        rows, patient_column=patient_column, label_column=label_column, score_column=score_column
    )
    if len(set(labels)) < 2:
        raise ValueError('At least one positive and one negative patient are required.')

    base = evaluate_scores(
        cleaned_rows,
        label_column=label_column,
        score_column=score_column,
        patient_column=patient_column,
        include_subgroups=bool(subgroup_column),
        subgroup_column=subgroup_column,
        include_bootstrap=True,
    )

    preds = [int(s >= threshold) for s in scores]
    accuracy = float(accuracy_score(labels, preds))
    cm = base['confusion_matrix']
    tn, fp, fn, tp = cm['tn'], cm['fp'], cm['fn'], cm['tp']
    fpr_rate = fp / (fp + tn) if (fp + tn) else None

    fpr_arr, tpr_arr, roc_thresh = roc_curve(labels, scores)
    prec_arr, rec_arr, pr_thresh = precision_recall_curve(labels, scores)

    # Failure cases sorted by error severity (only patient_id, label, score — no PHI)
    false_positives = sorted(
        [
            {'patientId': p, 'label': y, 'score': round(s, 4), 'errorType': 'false_positive'}
            for p, y, s in zip(patients, labels, scores)
            if y == 0 and s >= threshold
        ],
        key=lambda item: item['score'],
        reverse=True,
    )[:10]
    false_negatives = sorted(
        [
            {'patientId': p, 'label': y, 'score': round(s, 4), 'errorType': 'false_negative'}
            for p, y, s in zip(patients, labels, scores)
            if y == 1 and s < threshold
        ],
        key=lambda item: item['score'],
    )[:10]

    # Check patient-level split integrity
    splits = patient_level_split(cleaned_rows, patient_column=patient_column, seed=seed)
    split_patients = {name: {str(r[patient_column]) for r in items} for name, items in splits.items()}
    patient_leakage = bool(
        (split_patients['train'] & split_patients['validation'])
        or (split_patients['train'] & split_patients['test'])
        or (split_patients['validation'] & split_patients['test'])
    )

    quality_eval = None
    if all(r.get('quality_label') and r.get('gate_status') for r in cleaned_rows):
        quality_eval = evaluate_quality_gate(cleaned_rows)

    subgroups_summary = None
    if subgroup_column:
        try:
            subgroups_summary = evaluate_subgroups(
                cleaned_rows, subgroup_column, label_column, score_column, patient_column
            )
        except ValueError:
            subgroups_summary = {'status': 'insufficient_class_balance_in_subgroups'}

    return {
        'status': 'measured',
        'seed': seed,
        'patientLevelLeakageDetected': patient_leakage,
        'sampleSize': len(cleaned_rows),
        'patientCount': len(set(patients)),
        'metrics': {
            'accuracy': round(accuracy, 4),
            'precision': round(float(base['ppv']), 4),
            'recall': round(float(base['sensitivity']), 4),
            'sensitivity': round(float(base['sensitivity']), 4),
            'specificity': round(float(base['specificity']), 4) if base['specificity'] is not None else None,
            'f1': round(float(base['f1']), 4),
            'auroc': round(float(base['auroc']), 4),
            'auprc': round(float(base['auprc']), 4),
            'falsePositiveRate': round(fpr_rate, 4) if fpr_rate is not None else None,
            'falseNegativeRate': round(float(base['false_negative_rate']), 4) if base['false_negative_rate'] is not None else None,
            'brierScore': round(float(base['brier_score']), 4),
            'expectedCalibrationError': round(float(base['expected_calibration_error']['expected_calibration_error']), 4),
        },
        'confusionMatrix': cm,
        'bootstrap95Ci': base.get('bootstrap_95_ci'),
        'curves': {
            'roc': _downsample_curve(fpr_arr, tpr_arr, roc_thresh),
            'precisionRecall': _downsample_curve(rec_arr, prec_arr, pr_thresh),
            'calibration': calibration_bins(labels, scores, bins=10),
            'riskCoverage': risk_coverage_curve(labels, scores),
            'confidenceHistogram': confidence_histogram(scores, bins=10),
        },
        'failureCases': {
            'falsePositives': false_positives,
            'falseNegatives': false_negatives,
        },
        'qualityAssessmentPerformance': quality_eval,
        'subgroups': subgroups_summary,
    }
