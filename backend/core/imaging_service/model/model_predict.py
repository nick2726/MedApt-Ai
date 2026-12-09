"""Inference adapter for the bundled binary pneumonia model."""

from __future__ import annotations

import logging
import time

from .model_loader import ModelLoader
from .model_registry import BUNDLED_MODEL_NAME, get_active_model_spec
from .preprocessing import PreprocessedImage, preprocess_image_bytes

logger = logging.getLogger(__name__)
THRESHOLD = 0.5


def _prepare_image(image_file):
    """Backward-compatible helper returning normalized (1, 150, 150, 1) tensor."""
    image_file.seek(0)
    raw = image_file.read()
    image_file.seek(0)
    spec = get_active_model_spec()
    return preprocess_image_bytes(
        raw,
        target_size=spec.input_size,
        channels=spec.input_channels,
        preserve_aspect=False,
        preprocessing_version=spec.preprocessing_version,
    ).tensor


def predict_from_tensor(preprocessed: PreprocessedImage) -> dict:
    """Run inference on an already-preprocessed tensor without redundant decoding."""
    import numpy as np

    loader = ModelLoader.get_instance()
    model = loader.get_model()
    spec = get_active_model_spec()
    start = time.perf_counter()
    prediction = model(preprocessed.tensor, training=False)
    inference_ms = round((time.perf_counter() - start) * 1000, 2)

    raw_score = float(np.asarray(prediction).reshape(-1)[0])
    raw_score = max(0.0, min(1.0, raw_score))
    has_pneumonia = raw_score >= spec.decision_threshold
    return {
        'label': 'Pneumonia' if has_pneumonia else 'No pneumonia signal',
        'rawScore': raw_score,
        'score': raw_score,
        'scoreType': 'uncalibrated_model_score',
        'calibrated': False,
        'threshold': spec.decision_threshold,
        'modelId': spec.model_id,
        'modelName': BUNDLED_MODEL_NAME,
        'modelVersion': loader.get_model_version(),
        'preprocessingVersion': preprocessed.preprocessing_version,
        'inferenceLatencyMs': inference_ms,
        'source': 'image_model',
        'hasPneumonia': has_pneumonia,
    }


def predict_pneumonia(image_file) -> dict:
    """Return raw model output and provenance; never collapse it to a Boolean."""
    try:
        image_file.seek(0)
        raw = image_file.read()
        image_file.seek(0)
        spec = get_active_model_spec()
        preprocessed = preprocess_image_bytes(
            raw,
            target_size=spec.input_size,
            channels=spec.input_channels,
            preserve_aspect=False,
            preprocessing_version=spec.preprocessing_version,
        )
        return predict_from_tensor(preprocessed)
    except Exception:
        logger.exception('Error running pneumonia model inference')
        raise
