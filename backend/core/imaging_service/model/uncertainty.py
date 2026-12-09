"""Uncertainty estimation (MC Dropout, entropy, OOD screening) and abstention policy."""

from __future__ import annotations

import math
import time
from typing import Any


# Prototype operational thresholds (derived for research abstention policy; must be
# re-tuned on held-out validation risk-coverage experiments before clinical use).
MAX_ENTROPY_FOR_CERTAIN_FINDING = 0.85
MAX_MC_STD_FOR_CERTAIN_FINDING = 0.12
MIN_BOUNDARY_MARGIN = 0.10
DEFAULT_MC_SAMPLES = 12


def binary_entropy_bits(probability: float) -> float:
    """Normalized Shannon binary entropy in [0.0, 1.0] bits."""
    p = max(1e-7, min(1.0 - 1e-7, float(probability)))
    return float(-(p * math.log2(p) + (1.0 - p) * math.log2(1.0 - p)))


def _model_has_dropout(model) -> bool:
    return any('dropout' in layer.__class__.__name__.lower() for layer in getattr(model, 'layers', []))


def estimate_uncertainty(
    model,
    model_input,
    deterministic_score: float,
    *,
    n_samples: int = DEFAULT_MC_SAMPLES,
    seed: int = 42,
) -> dict[str, Any]:
    """Run batched MC Dropout (Dropout active, BatchNorm frozen) + predictive entropy."""
    import numpy as np
    import tensorflow as tf

    start = time.perf_counter()
    entropy = binary_entropy_bits(deterministic_score)
    margin = abs(float(deterministic_score) - 0.5)

    has_dropout = _model_has_dropout(model)
    if not has_dropout or n_samples < 2:
        return {
            'method': 'predictive_entropy_only',
            'mcDropoutSupported': False,
            'mcSamples': 1,
            'meanScore': float(deterministic_score),
            'epistemicStd': None,
            'predictiveEntropy': round(entropy, 4),
            'expectedEntropy': None,
            'mutualInformation': None,
            'decisionBoundaryMargin': round(margin, 4),
            'uncertaintyLevel': 'high' if (entropy >= MAX_ENTROPY_FOR_CERTAIN_FINDING or margin < MIN_BOUNDARY_MARGIN) else 'moderate' if entropy >= 0.55 else 'low',
            'latencyMs': round((time.perf_counter() - start) * 1000, 2),
        }

    # Replay layers on a single tiled batch with Dropout active and BatchNorm frozen
    # so BatchNorm running statistics are never corrupted during stochastic passes.
    tf.random.set_seed(seed)
    batched = tf.repeat(tf.convert_to_tensor(model_input, dtype=tf.float32), repeats=n_samples, axis=0)
    x = batched
    for layer in model.layers:
        is_dropout = 'dropout' in layer.__class__.__name__.lower()
        x = layer(x, training=is_dropout)
    samples = np.clip(np.asarray(x).reshape(-1).astype(np.float64), 0.0, 1.0)

    mean_score = float(samples.mean())
    epistemic_std = float(samples.std(ddof=0))
    pred_entropy = binary_entropy_bits(mean_score)
    expected_ent = float(np.mean([binary_entropy_bits(float(s)) for s in samples]))
    mutual_info = max(0.0, pred_entropy - expected_ent)

    is_high = (
        pred_entropy >= MAX_ENTROPY_FOR_CERTAIN_FINDING
        or epistemic_std >= MAX_MC_STD_FOR_CERTAIN_FINDING
        or margin < MIN_BOUNDARY_MARGIN
    )
    is_moderate = not is_high and (pred_entropy >= 0.55 or epistemic_std >= 0.06)
    level = 'high' if is_high else ('moderate' if is_moderate else 'low')

    return {
        'method': 'mc_dropout_and_predictive_entropy',
        'mcDropoutSupported': True,
        'mcSamples': int(n_samples),
        'meanScore': round(mean_score, 6),
        'epistemicStd': round(epistemic_std, 6),
        'predictiveEntropy': round(pred_entropy, 4),
        'expectedEntropy': round(expected_ent, 4),
        'mutualInformation': round(mutual_info, 6),
        'decisionBoundaryMargin': round(margin, 4),
        'uncertaintyLevel': level,
        'latencyMs': round((time.perf_counter() - start) * 1000, 2),
    }


def evaluate_abstention_policy(
    *,
    quality_result: dict[str, Any],
    model_output: dict[str, Any] | None,
    uncertainty: dict[str, Any] | None,
    calibration: dict[str, Any] | None,
) -> dict[str, Any]:
    """Intelligent abstention engine returning one of the 7 explicit policy states."""
    quality_state = quality_result.get('decisionState', '')
    quality_status = quality_result.get('status', 'failed')

    if quality_state == 'unsupported_input':
        return {
            'abstained': True,
            'policyState': 'out_of_distribution_input',
            'reasons': list(quality_result.get('reasons') or ['Input failed domain or format validation.']),
            'humanReviewRequired': True,
            'recommendedAction': 'Provide a valid grayscale PNG/JPEG chest radiograph.',
        }

    if quality_status == 'failed' or not quality_result.get('inferenceAllowed', True):
        return {
            'abstained': True,
            'policyState': 'unsuitable_image',
            'reasons': list(quality_result.get('reasons') or ['Technical image-quality checks failed.']),
            'humanReviewRequired': True,
            'recommendedAction': 'Repeat scan acquisition or upload a higher-quality image.',
        }

    if model_output is None:
        return {
            'abstained': True,
            'policyState': 'model_unavailable',
            'reasons': ['The inference model or artifact could not produce a valid prediction.'],
            'humanReviewRequired': True,
            'recommendedAction': 'Verify model artifact integrity and perform independent clinical review.',
        }

    reasons: list[str] = []
    if quality_status == 'needs_review':
        reasons.extend(quality_result.get('reasons') or ['Technical image-quality warnings detected.'])

    if uncertainty:
        if uncertainty.get('uncertaintyLevel') == 'high':
            if (uncertainty.get('decisionBoundaryMargin') or 0.0) < MIN_BOUNDARY_MARGIN:
                reasons.append('Raw score is near the 0.50 decision boundary (low discriminative margin).')
            if (uncertainty.get('predictiveEntropy') or 0.0) >= MAX_ENTROPY_FOR_CERTAIN_FINDING:
                reasons.append('Predictive entropy exceeds certainty threshold.')
            if (uncertainty.get('epistemicStd') or 0.0) >= MAX_MC_STD_FOR_CERTAIN_FINDING:
                reasons.append('Monte Carlo dropout variance indicates elevated epistemic uncertainty.')
            return {
                'abstained': True,
                'policyState': 'uncertain_finding',
                'reasons': reasons,
                'humanReviewRequired': True,
                'recommendedAction': 'Withhold automated binary call; clinician review of original radiograph is required.',
            }

    if calibration and calibration.get('status') != 'calibrated' and quality_status == 'needs_review':
        return {
            'abstained': False,
            'policyState': 'clinician_review_required',
            'reasons': reasons or ['Quality warnings present and probability calibration is unavailable.'],
            'humanReviewRequired': True,
            'recommendedAction': 'Interpret raw uncalibrated score alongside original scan and clinical context.',
        }

    if quality_status == 'needs_review':
        return {
            'abstained': False,
            'policyState': 'clinician_review_required',
            'reasons': reasons,
            'humanReviewRequired': True,
            'recommendedAction': 'Clinician verification required due to technical quality warnings.',
        }

    return {
        'abstained': False,
        'policyState': 'analysis_available',
        'reasons': [],
        'humanReviewRequired': True,  # Always true for a non-diagnostic decision-support prototype
        'recommendedAction': 'Correlate uncalibrated signal with clinical history and independent image review.',
    }


def derive_abstention_threshold(labels, scores, target_selective_accuracy: float = 0.90) -> dict[str, Any]:
    """Derive a boundary margin threshold from validation selective risk-coverage trade-off."""
    if not labels or len(labels) != len(scores):
        raise ValueError('Non-empty matched labels and scores are required.')

    best = None
    for margin in [round(x * 0.05, 2) for x in range(0, 9)]:
        kept = [(y, s) for y, s in zip(labels, scores) if abs(s - 0.5) >= margin]
        if not kept:
            continue
        acc = sum(int((s >= 0.5) == y) for y, s in kept) / len(kept)
        cov = len(kept) / len(labels)
        entry = {'minMargin': margin, 'coverage': round(cov, 4), 'selectiveAccuracy': round(acc, 4), 'selectiveRisk': round(1.0 - acc, 4)}
        if acc >= target_selective_accuracy and (best is None or cov > best['coverage']):
            best = entry
    return best or {'status': 'target_unmet', 'targetSelectiveAccuracy': target_selective_accuracy}
