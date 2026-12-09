"""Probability calibration utilities (Temperature Scaling, Platt Scaling, Isotonic Regression).

Runtime calibration remains explicitly `unavailable` unless a validated
calibration artifact fitted on held-out patient-level data is supplied.
"""

from __future__ import annotations

import json
import math
import os
import sys
from dataclasses import dataclass
from typing import Any

from evaluation_metrics import expected_calibration_error


def _ensure_windows_dll_order() -> None:
    """On Windows, importing SciPy/sklearn before TensorFlow can break _pywrap_tensorflow_internal DLL init."""
    if sys.platform == 'win32' and 'tensorflow' not in sys.modules:
        try:
            import tensorflow  # noqa: F401
        except Exception:
            pass


def _clip_prob(p: float, eps: float = 1e-6) -> float:
    return max(eps, min(1.0 - eps, float(p)))


def _logit(p: float) -> float:
    clipped = _clip_prob(p)
    return math.log(clipped / (1.0 - clipped))


def _sigmoid(z: float) -> float:
    if z >= 0:
        return 1.0 / (1.0 + math.exp(-z))
    exp_z = math.exp(z)
    return exp_z / (1.0 + exp_z)


@dataclass(frozen=True)
class CalibrationResult:
    calibration_status: str  # 'calibrated' | 'unavailable'
    method: str
    calibrated_probability: float | None
    raw_score: float
    calibration_artifact_id: str | None
    message: str

    def to_dict(self) -> dict[str, Any]:
        return {
            'status': self.calibration_status,
            'method': self.method,
            'calibratedProbability': self.calibrated_probability,
            'rawScore': self.raw_score,
            'artifactId': self.calibration_artifact_id,
            'message': self.message,
        }


class TemperatureScaler:
    """Single-parameter temperature scaling on logits: sigmoid(logit(p) / T)."""

    def __init__(self, temperature: float = 1.0):
        self.temperature = float(temperature)

    def fit(self, labels, scores) -> 'TemperatureScaler':
        _ensure_windows_dll_order()
        import numpy as np
        from scipy.optimize import minimize_scalar

        y = np.asarray(labels, dtype=np.float64)
        logits = np.asarray([_logit(s) for s in scores], dtype=np.float64)

        def nll(temp: float) -> float:
            if temp <= 0.05:
                return 1e9
            scaled = logits / temp
            probs = 1.0 / (1.0 + np.exp(-np.clip(scaled, -30, 30)))
            probs = np.clip(probs, 1e-7, 1.0 - 1e-7)
            return float(-np.mean(y * np.log(probs) + (1.0 - y) * np.log(1.0 - probs)))

        res = minimize_scalar(nll, bounds=(0.1, 10.0), method='bounded')
        self.temperature = float(res.x)
        return self

    def predict_proba(self, scores) -> list[float]:
        return [_sigmoid(_logit(s) / self.temperature) for s in scores]


class PlattScaler:
    """Two-parameter logistic calibration on logits: sigmoid(a * logit(p) + b)."""

    def __init__(self, coef: float = 1.0, intercept: float = 0.0):
        self.coef = float(coef)
        self.intercept = float(intercept)

    def fit(self, labels, scores) -> 'PlattScaler':
        _ensure_windows_dll_order()
        import numpy as np
        from sklearn.linear_model import LogisticRegression

        x = np.asarray([[_logit(s)] for s in scores], dtype=np.float64)
        y = np.asarray(labels, dtype=int)
        clf = LogisticRegression(C=1.0, solver='lbfgs')
        clf.fit(x, y)
        self.coef = float(clf.coef_[0][0])
        self.intercept = float(clf.intercept_[0])
        return self

    def predict_proba(self, scores) -> list[float]:
        return [_sigmoid(self.coef * _logit(s) + self.intercept) for s in scores]


class IsotonicScaler:
    """Non-parametric monotonic calibration via isotonic regression."""

    def __init__(self):
        self._model = None

    def fit(self, labels, scores) -> 'IsotonicScaler':
        _ensure_windows_dll_order()
        from sklearn.isotonic import IsotonicRegression

        iso = IsotonicRegression(y_min=0.0, y_max=1.0, out_of_bounds='clip')
        iso.fit(list(scores), list(labels))
        self._model = iso
        return self

    def predict_proba(self, scores) -> list[float]:
        if self._model is None:
            raise RuntimeError('IsotonicScaler must be fitted before prediction.')
        return [float(val) for val in self._model.predict(list(scores))]


def evaluate_calibration_methods(val_labels, val_scores, eval_labels=None, eval_scores=None) -> dict[str, Any]:
    """Fit Temperature, Platt, and Isotonic scalers on val split and select best by held-out ECE."""
    if len(val_labels) < 10 or len(set(val_labels)) < 2:
        raise ValueError('At least 10 labelled samples with both classes are required to fit calibration.')

    target_labels = list(eval_labels if eval_labels is not None else val_labels)
    target_scores = list(eval_scores if eval_scores is not None else val_scores)
    _ensure_windows_dll_order()
    from sklearn.metrics import brier_score_loss

    uncalibrated_ece = expected_calibration_error(target_labels, target_scores)['expected_calibration_error']
    uncalibrated_brier = float(brier_score_loss(target_labels, target_scores))

    temp = TemperatureScaler().fit(val_labels, val_scores)
    platt = PlattScaler().fit(val_labels, val_scores)
    iso = IsotonicScaler().fit(val_labels, val_scores)

    candidates = {
        'temperature_scaling': temp.predict_proba(target_scores),
        'platt_scaling': platt.predict_proba(target_scores),
        'isotonic_regression': iso.predict_proba(target_scores),
    }

    report = {
        'uncalibrated': {'ece': uncalibrated_ece, 'brier': uncalibrated_brier},
        'methods': {},
    }
    best_method = 'uncalibrated'
    best_ece = uncalibrated_ece
    for name, probs in candidates.items():
        ece = expected_calibration_error(target_labels, probs)['expected_calibration_error']
        brier = float(brier_score_loss(target_labels, probs))
        report['methods'][name] = {'ece': ece, 'brier': brier}
        if ece < best_ece:
            best_ece = ece
            best_method = name
    report['selectedMethod'] = best_method
    report['temperature'] = temp.temperature
    report['platt'] = {'coef': platt.coef, 'intercept': platt.intercept}
    return report


def apply_runtime_calibration(raw_score: float, artifact_path: str | None = None) -> CalibrationResult:
    """Apply calibration only when a validated external calibration artifact exists."""
    path = artifact_path or os.getenv('XRAY_CALIBRATION_ARTIFACT_PATH', '').strip()
    if not path or not os.path.isfile(path):
        return CalibrationResult(
            calibration_status='unavailable',
            method='none',
            calibrated_probability=None,
            raw_score=float(raw_score),
            calibration_artifact_id=None,
            message='Probability calibration is unavailable: no validated held-out calibration artifact is loaded.',
        )

    with open(path, 'r', encoding='utf-8') as handle:
        artifact = json.load(handle)
    method = artifact.get('method')
    artifact_id = artifact.get('artifactId', 'custom-calibration')
    if method == 'temperature_scaling' and isinstance(artifact.get('temperature'), (int, float)):
        prob = TemperatureScaler(float(artifact['temperature'])).predict_proba([raw_score])[0]
        return CalibrationResult('calibrated', method, round(prob, 6), float(raw_score), artifact_id, 'Calibrated via temperature scaling.')
    if method == 'platt_scaling' and isinstance(artifact.get('coef'), (int, float)) and isinstance(artifact.get('intercept'), (int, float)):
        prob = PlattScaler(float(artifact['coef']), float(artifact['intercept'])).predict_proba([raw_score])[0]
        return CalibrationResult('calibrated', method, round(prob, 6), float(raw_score), artifact_id, 'Calibrated via Platt scaling.')

    return CalibrationResult(
        calibration_status='unavailable',
        method='none',
        calibrated_probability=None,
        raw_score=float(raw_score),
        calibration_artifact_id=None,
        message='Calibration artifact is unsupported or incomplete; raw score remains uncalibrated.',
    )
