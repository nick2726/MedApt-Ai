"""Reproducible evaluation utilities for labelled, patient-level datasets.

This module intentionally produces no result without valid labelled input. It is
an evaluation tool, not a source of clinical claims or application predictions.
"""

from __future__ import annotations

import argparse
import csv
import math
import random
import sys
from collections import defaultdict
from typing import Iterable


def _float(value, field):
    try:
        result = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f'{field} must contain numeric values') from exc
    if not math.isfinite(result):
        raise ValueError(f'{field} contains a non-finite value')
    return result


def validate_patient_rows(rows, patient_column='patient_id', label_column='label', score_column='score'):
    rows = list(rows)
    if not rows:
        raise ValueError('Clinical evaluation is unavailable: no labelled rows were supplied.')
    patients = [str(row.get(patient_column, '')).strip() for row in rows]
    if any(not patient for patient in patients):
        raise ValueError('Every row must contain a patient identifier.')
    labels = [int(_float(row.get(label_column), label_column)) for row in rows]
    if any(label not in (0, 1) for label in labels):
        raise ValueError(f'{label_column} must contain only 0 or 1.')
    scores = [_float(row.get(score_column), score_column) for row in rows]
    if any(score < 0 or score > 1 for score in scores):
        raise ValueError(f'{score_column} must be between 0 and 1.')
    return rows, patients, labels, scores


def patient_level_split(rows, patient_column='patient_id', seed=7, train_fraction=.7, validation_fraction=.15):
    """Split by patient, never by image row."""
    rows = list(rows)
    patients = sorted({str(row[patient_column]) for row in rows})
    random.Random(seed).shuffle(patients)
    train_end = int(len(patients) * train_fraction)
    validation_end = train_end + int(len(patients) * validation_fraction)
    groups = {
        'train': set(patients[:train_end]),
        'validation': set(patients[train_end:validation_end]),
        'test': set(patients[validation_end:]),
    }
    return {
        name: [row for row in rows if str(row[patient_column]) in patient_ids]
        for name, patient_ids in groups.items()
    }


def _bootstrap(values, statistic, iterations=1000, seed=7):
    rng = random.Random(seed)
    values = list(values)
    if not values:
        return None
    samples = []
    for _ in range(iterations):
        sample = [values[rng.randrange(len(values))] for _ in values]
        samples.append(statistic(sample))
    samples.sort()
    return {
        'lower': samples[int(iterations * .025)],
        'upper': samples[int(iterations * .975) - 1],
        'iterations': iterations,
    }


def threshold_analysis(labels, scores, thresholds=(.1, .2, .3, .4, .5, .6, .7, .8, .9)):
    """Return operating points without selecting a clinical threshold."""
    results = []
    for threshold in thresholds:
        positives = [int(score >= threshold) for score in scores]
        tp = sum(label == 1 and prediction == 1 for label, prediction in zip(labels, positives))
        tn = sum(label == 0 and prediction == 0 for label, prediction in zip(labels, positives))
        fp = sum(label == 0 and prediction == 1 for label, prediction in zip(labels, positives))
        fn = sum(label == 1 and prediction == 0 for label, prediction in zip(labels, positives))
        results.append({
            'threshold': threshold,
            'sensitivity': tp / (tp + fn) if tp + fn else None,
            'specificity': tn / (tn + fp) if tn + fp else None,
            'ppv': tp / (tp + fp) if tp + fp else None,
            'npv': tn / (tn + fn) if tn + fn else None,
        })
    return results


def calibration_bins(labels, scores, bins=10):
    """Return reliability-bin counts and observed/mean scores."""
    result = []
    for index in range(bins):
        low = index / bins
        high = (index + 1) / bins
        selected = [(label, score) for label, score in zip(labels, scores) if low <= score < high or (index == bins - 1 and score == high)]
        result.append({
            'lower': low,
            'upper': high,
            'count': len(selected),
            'meanScore': sum(score for _, score in selected) / len(selected) if selected else None,
            'observedRate': sum(label for label, _ in selected) / len(selected) if selected else None,
        })
    return result


def expected_calibration_error(labels, scores, bins=10):
    """Return weighted expected calibration error, without claiming calibration."""
    if bins <= 0:
        raise ValueError('bins must be positive')
    if not labels:
        raise ValueError('Expected calibration error is unavailable without labelled data.')
    if len(labels) != len(scores):
        raise ValueError('labels and scores must have the same length')
    if any(label not in (0, 1) for label in labels):
        raise ValueError('labels must contain only 0 or 1')
    if any(not math.isfinite(float(score)) or score < 0 or score > 1 for score in scores):
        raise ValueError('scores must be finite and between 0 and 1')
    reliability = calibration_bins(labels, scores, bins)
    total = len(labels)
    error = sum(
        (item['count'] / total) * abs(item['meanScore'] - item['observedRate'])
        for item in reliability
        if item['count'] and item['meanScore'] is not None and item['observedRate'] is not None
    )
    return {
        'bins': bins,
        'expected_calibration_error': error,
        'reliability_bins': reliability,
        'interpretation': 'descriptive_calibration_error_on_supplied_labelled_data',
    }


def _decision_payload(row):
    payload = row.get('decision', row) if isinstance(row, dict) else {}
    return payload if isinstance(payload, dict) else {}


def aggregate_override_rate(decisions, arm='clinician_ai'):
    """Aggregate only explicit boolean ``overrode_ai`` fields."""
    eligible = []
    for row in decisions:
        if not isinstance(row, dict) or row.get('arm') != arm:
            continue
        payload = _decision_payload(row)
        if isinstance(payload.get('overrode_ai'), bool):
            eligible.append(payload['overrode_ai'])
    if not eligible:
        raise ValueError('Override rate is unavailable without explicit structured overrode_ai fields.')
    overrides = sum(eligible)
    return {
        'arm': arm,
        'cases': len(eligible),
        'overrides': overrides,
        'override_rate': overrides / len(eligible),
        'definition': 'overrode_ai must be an explicit boolean in the structured decision payload.',
    }


def human_ai_agreement(decisions, arm='clinician_ai'):
    """Compare explicit human_decision and ai_decision values only."""
    comparable = []
    for row in decisions:
        if not isinstance(row, dict) or row.get('arm') != arm:
            continue
        payload = _decision_payload(row)
        human = payload.get('human_decision')
        ai = payload.get('ai_decision')
        if human is not None and ai is not None:
            comparable.append((str(human), str(ai)))
    if not comparable:
        raise ValueError('Human-AI agreement is unavailable without paired structured decisions.')
    agreement = sum(human == ai for human, ai in comparable)
    matrix = defaultdict(lambda: defaultdict(int))
    for human, ai in comparable:
        matrix[human][ai] += 1
    return {
        'arm': arm,
        'comparable_cases': len(comparable),
        'agreement_count': agreement,
        'disagreement_count': len(comparable) - agreement,
        'agreement_rate': agreement / len(comparable),
        'confusion_matrix': {human: dict(ai_values) for human, ai_values in matrix.items()},
    }


def evaluate_quality_gate(rows, gate_column='gate_status', label_column='quality_label'):
    """Evaluate a technical gate only against explicit quality reference labels."""
    if not rows:
        raise ValueError('Quality-gate performance is unavailable without labelled quality data.')
    pairs = []
    for row in rows:
        label = row.get(label_column)
        gate = row.get(gate_column)
        if label not in {'acceptable_quality', 'unacceptable_quality'}:
            raise ValueError('Quality labels must be acceptable_quality or unacceptable_quality.')
        if gate not in {'passed', 'failed'}:
            raise ValueError('Quality-gate labels must be passed or failed for performance evaluation.')
        pairs.append((label == 'acceptable_quality', gate == 'passed'))
    tp = sum(label and predicted for label, predicted in pairs)
    tn = sum(not label and not predicted for label, predicted in pairs)
    fp = sum(not label and predicted for label, predicted in pairs)
    fn = sum(label and not predicted for label, predicted in pairs)
    acceptable = tp + fn
    unacceptable = tn + fp
    return {
        'n_cases': len(pairs),
        'sensitivity': tp / acceptable if acceptable else None,
        'specificity': tn / unacceptable if unacceptable else None,
        'false_rejection_rate': fn / acceptable if acceptable else None,
        'false_acceptance_rate': fp / unacceptable if unacceptable else None,
        'confusion_matrix': {'tp': tp, 'tn': tn, 'fp': fp, 'fn': fn},
        'reference_status': 'labelled_quality_reference_data',
    }


def evaluate_subgroups(rows, subgroup_column, label_column='label', score_column='score', patient_column='patient_id'):
    """Evaluate explicit subgroup metadata without inferring protected attributes."""
    groups = defaultdict(list)
    for row in rows:
        value = str(row.get(subgroup_column, '')).strip()
        if value:
            groups[value].append(row)
    return {group: evaluate_scores(group_rows, label_column, score_column, patient_column) for group, group_rows in groups.items()}


def bootstrap_metric_intervals(rows, label_column='label', score_column='score', patient_column='patient_id', iterations=1000, seed=7):
    """Patient-row bootstrap intervals; use patient-level resampling for repeated images."""
    rows = list(rows)
    patient_groups = defaultdict(list)
    for row in rows:
        patient_groups[str(row[patient_column])].append(row)
    patients = list(patient_groups)
    rng = random.Random(seed)
    values = defaultdict(list)
    for _ in range(iterations):
        sample = []
        for _ in patients:
            sample.extend(patient_groups[rng.choice(patients)])
        try:
            result = evaluate_scores(sample, label_column, score_column, patient_column, include_bootstrap=False)
        except ValueError:
            continue
        for metric in ('auroc', 'auprc', 'sensitivity', 'specificity', 'f1', 'false_negative_rate', 'ppv', 'npv', 'brier_score'):
            if result.get(metric) is not None:
                values[metric].append(result[metric])
    intervals = {}
    for metric, samples in values.items():
        samples.sort()
        intervals[metric] = {
            'lower': samples[int(len(samples) * .025)],
            'upper': samples[max(0, int(len(samples) * .975) - 1)],
            'iterations': len(samples),
            'seed': seed,
        }
    return intervals


def evaluate_scores(rows, label_column='label', score_column='score', patient_column='patient_id', include_subgroups=False, subgroup_column=None, include_bootstrap=True):
    """Compute metrics using scikit-learn only when real labelled data is present."""
    rows, patients, labels, scores = validate_patient_rows(rows, patient_column, label_column, score_column)
    if len(set(labels)) < 2:
        raise ValueError('At least one positive and one negative patient are required.')
    if sys.platform == 'win32' and 'tensorflow' not in sys.modules:
        try:
            import tensorflow  # noqa: F401
        except Exception:
            pass
    try:
        from sklearn.metrics import (
            average_precision_score,
            brier_score_loss,
            f1_score,
            precision_score,
            recall_score,
            roc_auc_score,
            confusion_matrix,
        )
    except ImportError as exc:
        raise RuntimeError('Install the declared evaluation dependencies before computing metrics.') from exc

    threshold = .5
    predictions = [int(score >= threshold) for score in scores]
    tn, fp, fn, tp = confusion_matrix(labels, predictions, labels=[0, 1]).ravel()
    specificity = tn / (tn + fp) if tn + fp else None
    metrics = {
        'n_rows': len(rows),
        'n_patients': len(set(patients)),
        'positive_rows': sum(labels),
        'negative_rows': len(labels) - sum(labels),
        'threshold': threshold,
        'auroc': roc_auc_score(labels, scores),
        'auprc': average_precision_score(labels, scores),
        'sensitivity': recall_score(labels, predictions, zero_division=0),
        'specificity': specificity,
        'f1': f1_score(labels, predictions, zero_division=0),
        'false_negative_rate': fn / (fn + tp) if fn + tp else None,
        'ppv': precision_score(labels, predictions, zero_division=0),
        'npv': tn / (tn + fn) if tn + fn else None,
        'brier_score': brier_score_loss(labels, scores),
        'confusion_matrix': {'tn': int(tn), 'fp': int(fp), 'fn': int(fn), 'tp': int(tp)},
        'clinical_claim_status': 'evaluation_result_from_supplied_labelled_data',
        'threshold_analysis': threshold_analysis(labels, scores),
        'calibration_bins': calibration_bins(labels, scores),
        'expected_calibration_error': expected_calibration_error(labels, scores),
    }
    if include_bootstrap:
        metrics['bootstrap_95_ci'] = bootstrap_metric_intervals(rows, label_column, score_column, patient_column)
    if include_subgroups and subgroup_column:
        metrics['subgroups'] = evaluate_subgroups(rows, subgroup_column, label_column, score_column, patient_column)
    return metrics


def load_csv(path):
    with open(path, newline='', encoding='utf-8') as handle:
        return list(csv.DictReader(handle))


def main():
    parser = argparse.ArgumentParser(description='Evaluate a model on labelled patient-level data.')
    parser.add_argument('csv_path')
    parser.add_argument('--patient-column', default='patient_id')
    parser.add_argument('--label-column', default='label')
    parser.add_argument('--score-column', default='score')
    args = parser.parse_args()
    import json
    print(json.dumps(evaluate_scores(load_csv(args.csv_path), args.label_column, args.score_column, args.patient_column), indent=2))


if __name__ == '__main__':
    main()
