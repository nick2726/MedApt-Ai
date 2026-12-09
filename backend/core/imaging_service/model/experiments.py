"""Reproducible candidate architecture definitions and experiment harness.

This module provides transfer-learning candidate builders (DenseNet121,
EfficientNetB0, ResNet50) at 224x224 and compares them against the bundled
150x150 CNN only when a valid patient-level labelled dataset is supplied.
It never fabricates benchmark accuracy or clinical validation metrics.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class CandidateArchitectureSpec:
    key: str
    display_name: str
    input_size: tuple[int, int]
    channels: int
    rationale: str


CANDIDATE_ARCHITECTURES: dict[str, CandidateArchitectureSpec] = {
    'custom_cnn_150': CandidateArchitectureSpec(
        key='custom_cnn_150',
        display_name='Bundled 5-block CNN (150x150)',
        input_size=(150, 150),
        channels=1,
        rationale='Baseline bundled artifact; lightweight (~1.25M trainable params) but limited spatial resolution.',
    ),
    'densenet121_224': CandidateArchitectureSpec(
        key='densenet121_224',
        display_name='DenseNet121 Transfer Learning (224x224)',
        input_size=(224, 224),
        channels=3,
        rationale='Dense feature reuse well-suited for thoracic opacity patterns (e.g., CheXNet-style baselines).',
    ),
    'efficientnet_b0_224': CandidateArchitectureSpec(
        key='efficientnet_b0_224',
        display_name='EfficientNetB0 Transfer Learning (224x224)',
        input_size=(224, 224),
        channels=3,
        rationale='Compound-scaled backbone balancing parameter efficiency and 224x224 resolution.',
    ),
    'resnet50_224': CandidateArchitectureSpec(
        key='resnet50_224',
        display_name='ResNet50 Transfer Learning (224x224)',
        input_size=(224, 224),
        channels=3,
        rationale='Standard residual CNN baseline for chest radiograph benchmarking.',
    ),
}


DATASET_COMPATIBILITY_GUIDE: dict[str, dict[str, Any]] = {
    'rsna_pneumonia': {
        'name': 'RSNA Pneumonia Detection Challenge (Kaggle / NIH)',
        'license_scope': 'Research competition terms; requires user download and attribution.',
        'label_compatibility': 'Direct binary pneumonia opacity target (Target=1 vs 0) with patientId.',
        'recommended_use': 'Primary binary pneumonia training, calibration, and patient-level validation.',
    },
    'nih_chestxray14': {
        'name': 'NIH ChestX-ray14',
        'license_scope': 'Public research release (CC0 / NIH Clinical Center); NLP-mined labels.',
        'label_compatibility': 'Multi-label; Pneumonia class exists alongside 13 other findings with Patient ID.',
        'recommended_use': 'External domain-shift testing and non-pneumonia thoracic OOD stress testing.',
    },
    'chexpert': {
        'name': 'Stanford CheXpert',
        'license_scope': 'Stanford research use agreement; requires institutional registration.',
        'label_compatibility': 'Includes explicit uncertain (-1) pneumonia labels; supports uncertainty evaluation.',
        'recommended_use': 'Uncertainty policy calibration and multi-site transfer evaluation.',
    },
}


def build_candidate_model(architecture_key: str, *, weights: str | None = None, dropout_rate: float = 0.2):
    """Build an uncompiled or compiled Keras candidate architecture for experimentation."""
    if architecture_key not in CANDIDATE_ARCHITECTURES:
        raise ValueError(f'Unknown candidate architecture: {architecture_key}')
    import tensorflow as tf

    spec = CANDIDATE_ARCHITECTURES[architecture_key]
    h, w = spec.input_size
    c = spec.channels

    if architecture_key == 'custom_cnn_150':
        inputs = tf.keras.Input(shape=(h, w, c))
        x = tf.keras.layers.Conv2D(32, 3, padding='same', activation='relu')(inputs)
        x = tf.keras.layers.BatchNormalization()(x)
        x = tf.keras.layers.MaxPooling2D()(x)
        x = tf.keras.layers.Conv2D(64, 3, padding='same', activation='relu')(x)
        x = tf.keras.layers.Dropout(0.1)(x)
        x = tf.keras.layers.BatchNormalization()(x)
        x = tf.keras.layers.MaxPooling2D()(x)
        x = tf.keras.layers.Conv2D(128, 3, padding='same', activation='relu')(x)
        x = tf.keras.layers.Dropout(dropout_rate)(x)
        x = tf.keras.layers.BatchNormalization()(x)
        x = tf.keras.layers.MaxPooling2D()(x)
        x = tf.keras.layers.GlobalAveragePooling2D()(x)
        x = tf.keras.layers.Dense(128, activation='relu')(x)
        x = tf.keras.layers.Dropout(dropout_rate)(x)
        outputs = tf.keras.layers.Dense(1, activation='sigmoid')(x)
        return tf.keras.Model(inputs, outputs, name='custom_cnn_150')

    backbone_cls = {
        'densenet121_224': tf.keras.applications.DenseNet121,
        'efficientnet_b0_224': tf.keras.applications.EfficientNetB0,
        'resnet50_224': tf.keras.applications.ResNet50,
    }[architecture_key]

    inputs = tf.keras.Input(shape=(h, w, c))
    backbone = backbone_cls(include_top=False, weights=weights, input_tensor=inputs, pooling='avg')
    x = tf.keras.layers.Dropout(dropout_rate)(backbone.output)
    outputs = tf.keras.layers.Dense(1, activation='sigmoid')(x)
    return tf.keras.Model(inputs, outputs, name=architecture_key)


def plan_experiment(rows: list[dict[str, Any]] | None = None, *, seed: int = 42) -> dict[str, Any]:
    """Prepare a leak-free patient-level split or report dataset unavailability."""
    from evaluation_metrics import patient_level_split

    if not rows:
        return {
            'status': 'dataset_unavailable',
            'seed': seed,
            'message': 'Candidate model training/comparison requires a supplied patient-level labelled dataset.',
            'candidates': {k: v.display_name for k, v in CANDIDATE_ARCHITECTURES.items()},
            'datasets': DATASET_COMPATIBILITY_GUIDE,
        }

    splits = patient_level_split(rows, patient_column='patient_id', seed=seed)
    return {
        'status': 'split_ready',
        'seed': seed,
        'counts': {name: len(items) for name, items in splits.items()},
        'candidates': list(CANDIDATE_ARCHITECTURES.keys()),
    }
