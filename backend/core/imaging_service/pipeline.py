"""Unified 12-stage AI inference pipeline with per-stage timing and contracts.

Stages:
1-3. File validation, image-quality assessment, heuristic domain screening (ScanQualityGuardian)
4.   Deterministic versioned preprocessing
5.   Model inference (or patched test adapter)
6.   Probability calibration (explicit unavailable if no validated artifact)
7.   Uncertainty estimation (MC Dropout + predictive entropy + margin)
8.   Abstention policy evaluation
9.   Explainable AI attribution bundle (Grad-CAM, Grad-CAM++, Occlusion, Integrated Gradients)
10.  Structured result contract assembly
11.  Audit persistence (delegated to views/models)
12.  Clinician review workflow metadata
"""

from __future__ import annotations

import math
import time
from typing import Any, Callable

from django.utils import timezone

from .knowledge_base import calculate
from .model.calibration import apply_runtime_calibration
from .model.localization import generate_grad_cam
from .model.model_loader import ModelLoader
from .model.model_predict import predict_from_tensor
from .model.model_registry import get_active_model_spec
from .model.preprocessing import preprocess_image_bytes
from .model.uncertainty import estimate_uncertainty, evaluate_abstention_policy
from .quality_guardian import ScanQualityGuardian


def _is_usable_prediction(model_output: Any) -> bool:
    if not isinstance(model_output, dict):
        return False
    score = model_output.get('rawScore')
    return (
        isinstance(model_output.get('label'), str)
        and isinstance(score, (int, float))
        and math.isfinite(float(score))
        and 0.0 <= float(score) <= 1.0
    )


def _heuristic_findings(result: dict[str, Any]) -> list[dict[str, Any]]:
    return [
        {
            'label': label,
            'confidence': float(value),
            'calibrated': False,
            'scoreType': 'heuristic_score',
            'source': 'clinical_heuristic',
        }
        for label, value in result.items()
        if isinstance(value, (int, float))
    ]


class UnifiedInferencePipeline:
    """Deterministic orchestrator for quality-gated, uncertainty-aware inference."""

    @classmethod
    def run(
        cls,
        *,
        image_file,
        vitals_params: dict[str, Any],
        age: int,
        predict_override: Callable[[Any], dict[str, Any]] | None = None,
        grad_cam_fn: Callable[..., dict[str, Any]] | None = None,
        loader_instance=None,
    ) -> dict[str, Any]:
        pipeline_start = time.perf_counter()
        timings: dict[str, float] = {}
        spec = get_active_model_spec()

        # Stages 1-3: File validation, image quality, and domain screening
        t0 = time.perf_counter()
        quality = ScanQualityGuardian.evaluate(image_file)
        payload = quality.pop('_payload', None)
        timings['qualityGuardianMs'] = round((time.perf_counter() - t0) * 1000, 2)

        if quality['status'] == 'failed' or not quality.get('inferenceAllowed', True):
            abstention = evaluate_abstention_policy(
                quality_result=quality,
                model_output=None,
                uncertainty=None,
                calibration=None,
            )
            return {
                'outcome': 'quality_failed',
                'supportedInputStatus': 'unsupported' if quality.get('decisionState') == 'unsupported_input' else 'supported_with_quality_failure',
                'quality': quality,
                'abstention': abstention,
                'calibration': apply_runtime_calibration(0.0).to_dict(),
                'uncertainty': None,
                'localization': {'status': 'unavailable', 'source': 'unknown'},
                'modelOutput': None,
                'heuristics': None,
                'timingsMs': timings,
                'totalLatencyMs': round((time.perf_counter() - pipeline_start) * 1000, 2),
                'spec': spec,
                'timestamp': timezone.now().isoformat(),
            }

        # Stage 4: Deterministic preprocessing (reuse bytes read in Stage 1)
        t0 = time.perf_counter()
        if payload is None:
            image_file.seek(0)
            payload = image_file.read()
            image_file.seek(0)
        preprocessed = preprocess_image_bytes(
            payload,
            target_size=spec.input_size,
            channels=spec.input_channels,
            preserve_aspect=False,
            preprocessing_version=spec.preprocessing_version,
        )
        timings['preprocessingMs'] = round((time.perf_counter() - t0) * 1000, 2)

        # Stage 5: Model inference (honor test patches on predict_pneumonia if provided)
        t0 = time.perf_counter()
        if predict_override is not None:
            model_output = predict_override(image_file)
        else:
            model_output = predict_from_tensor(preprocessed)
        timings['modelInferenceMs'] = round((time.perf_counter() - t0) * 1000, 2)

        if not _is_usable_prediction(model_output):
            abstention = evaluate_abstention_policy(
                quality_result=quality,
                model_output=None,
                uncertainty=None,
                calibration=None,
            )
            return {
                'outcome': 'indeterminate',
                'supportedInputStatus': 'supported',
                'quality': quality,
                'abstention': abstention,
                'calibration': None,
                'uncertainty': None,
                'localization': {'status': 'unavailable', 'source': 'unknown'},
                'modelOutput': None,
                'heuristics': None,
                'timingsMs': timings,
                'totalLatencyMs': round((time.perf_counter() - pipeline_start) * 1000, 2),
                'spec': spec,
                'timestamp': timezone.now().isoformat(),
            }

        raw_score = float(model_output['rawScore'])
        loader = loader_instance or ModelLoader.get_instance()
        model = loader.get_model()

        # Stage 6: Probability calibration
        t0 = time.perf_counter()
        calibration = apply_runtime_calibration(raw_score).to_dict()
        timings['calibrationMs'] = round((time.perf_counter() - t0) * 1000, 2)

        # Stage 7: Uncertainty estimation (MC Dropout + predictive entropy)
        t0 = time.perf_counter()
        uncertainty = estimate_uncertainty(model, preprocessed.tensor, raw_score)
        timings['uncertaintyMs'] = round((time.perf_counter() - t0) * 1000, 2)

        # Stage 8: Abstention policy
        t0 = time.perf_counter()
        abstention = evaluate_abstention_policy(
            quality_result=quality,
            model_output=model_output,
            uncertainty=uncertainty,
            calibration=calibration,
        )
        timings['abstentionMs'] = round((time.perf_counter() - t0) * 1000, 2)

        # Stage 9: Explainability generation (degrades gracefully on error)
        t0 = time.perf_counter()
        xai_runner = grad_cam_fn or generate_grad_cam
        xai_model_version = model_output.get('modelVersion') or (
            loader.get_model_version() if hasattr(loader, 'get_model_version') else spec.model_id
        )
        try:
            try:
                localization = xai_runner(
                    image_file,
                    model,
                    model_version=xai_model_version,
                )
            except TypeError:
                # Backward-compatible support for test mocks with 2-arg signature
                localization = xai_runner(image_file, model)
            if not isinstance(localization, dict) or 'status' not in localization:
                localization = {'status': 'unavailable', 'source': 'unknown'}
        except Exception:
            localization = {
                'status': 'unavailable',
                'source': 'unknown',
                'reason': 'Explainability generation failed safely without blocking assessment.',
            }
        timings['explainabilityMs'] = round((time.perf_counter() - t0) * 1000, 2)

        # Separate non-imaging clinical heuristics (deliberately decoupled from image score)
        t0 = time.perf_counter()
        heuristic_raw = calculate(has_pneumonia=False, **vitals_params)
        heuristics = _heuristic_findings(heuristic_raw)
        timings['clinicalHeuristicsMs'] = round((time.perf_counter() - t0) * 1000, 2)

        if abstention['abstained']:
            status_name = 'indeterminate'
        elif quality['status'] == 'needs_review' or abstention['policyState'] == 'clinician_review_required':
            status_name = 'needs_review'
        else:
            status_name = 'complete'

        return {
            'outcome': status_name,
            'supportedInputStatus': 'supported',
            'quality': quality,
            'preprocessed': preprocessed,
            'modelOutput': model_output,
            'calibration': calibration,
            'uncertainty': uncertainty,
            'abstention': abstention,
            'localization': localization,
            'heuristics': heuristics,
            'timingsMs': timings,
            'totalLatencyMs': round((time.perf_counter() - pipeline_start) * 1000, 2),
            'spec': spec,
            'age': age,
            'timestamp': timezone.now().isoformat(),
        }
