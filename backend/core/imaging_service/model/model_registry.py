"""Model registry, provenance metadata, and SHA-256 checksum verification."""

from __future__ import annotations

import hashlib
import os
from dataclasses import asdict, dataclass
from typing import Any


BUNDLED_MODEL_ID = 'bundled-pneumonia-cnn-v1'
BUNDLED_MODEL_NAME = 'Bundled chest X-ray pneumonia classifier'
BUNDLED_MODEL_SHA256 = '4008b9e8d1ab21c526db8da512a03ed3062118441544a793967ee0d906beaa61'
BUNDLED_MODEL_ARCHITECTURE = '5-block Sequential CNN (Conv2D + BatchNorm + Dropout + MaxPool -> Dense 128 -> Sigmoid)'
BUNDLED_INPUT_SIZE = (150, 150)
BUNDLED_INPUT_CHANNELS = 1
BUNDLED_PREPROCESSING_VERSION = 'preproc-v2.0-gray150-unit'


class ModelIntegrityError(RuntimeError):
    """Raised when the model artifact is missing, unreadable, or fails checksum verification."""


@dataclass(frozen=True)
class ModelSpec:
    model_id: str
    model_name: str
    architecture: str
    input_size: tuple[int, int]
    input_channels: int
    preprocessing_version: str
    decision_threshold: float
    expected_sha256: str
    training_provenance_status: str
    clinical_validation_status: str
    supported_conditions: tuple[str, ...]
    limitations: tuple[str, ...]

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data['input_size'] = list(self.input_size)
        data['supported_conditions'] = list(self.supported_conditions)
        data['limitations'] = list(self.limitations)
        return data


def get_active_model_spec() -> ModelSpec:
    expected_sha = os.getenv('XRAY_MODEL_EXPECTED_SHA256', BUNDLED_MODEL_SHA256).strip().lower()
    return ModelSpec(
        model_id=BUNDLED_MODEL_ID,
        model_name=BUNDLED_MODEL_NAME,
        architecture=BUNDLED_MODEL_ARCHITECTURE,
        input_size=BUNDLED_INPUT_SIZE,
        input_channels=BUNDLED_INPUT_CHANNELS,
        preprocessing_version=BUNDLED_PREPROCESSING_VERSION,
        decision_threshold=0.5,
        expected_sha256=expected_sha,
        training_provenance_status='unknown_bundled_artifact',
        clinical_validation_status='unvalidated_research_prototype',
        supported_conditions=('Pneumonia (binary screening signal only)',),
        limitations=(
            'Trained at 150x150 grayscale resolution; fine pulmonary structures may be lost during downsampling.',
            'Training dataset provenance, demographic distribution, and calibration evidence are unverified.',
            'Does not detect COVID-19, tuberculosis, nodules, pneumothorax, effusion, or fractures.',
            'Returned scores are uncalibrated raw sigmoid outputs, not clinical probabilities.',
        ),
    )


def compute_file_sha256(file_path: str) -> str:
    digest = hashlib.sha256()
    with open(file_path, 'rb') as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def verify_model_checksum(model_path: str, expected_sha256: str | None = None) -> dict[str, Any]:
    """Verify model file exists and matches expected SHA-256 checksum."""
    if not os.path.isfile(model_path):
        raise ModelIntegrityError(f'Model artifact not found at {model_path}.')
    actual_sha256 = compute_file_sha256(model_path)
    target_sha = (expected_sha256 or get_active_model_spec().expected_sha256).strip().lower()
    verified = True
    if target_sha and target_sha != 'skip':
        verified = actual_sha256.lower() == target_sha
        if not verified:
            raise ModelIntegrityError(
                f'Model artifact checksum mismatch: expected {target_sha[:16]}, got {actual_sha256[:16]}.'
            )
    return {
        'verified': verified,
        'sha256': actual_sha256,
        'versionTag': f'sha256:{actual_sha256[:16]}',
        'sizeBytes': os.path.getsize(model_path),
    }
