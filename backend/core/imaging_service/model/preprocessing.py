"""Versioned, deterministic image preprocessing for chest X-ray inference."""

from __future__ import annotations

import io
from dataclasses import dataclass
from typing import Any

from .model_registry import BUNDLED_INPUT_CHANNELS, BUNDLED_INPUT_SIZE, BUNDLED_PREPROCESSING_VERSION


@dataclass(frozen=True)
class PreprocessedImage:
    tensor: Any  # np.ndarray of shape (1, H, W, C), float32 in [0, 1]
    original_width: int
    original_height: int
    original_mode: str
    target_size: tuple[int, int]
    channels: int
    preprocessing_version: str
    aspect_preserved: bool
    stats: dict[str, float]


def preprocess_image_bytes(
    payload: bytes,
    *,
    target_size: tuple[int, int] = BUNDLED_INPUT_SIZE,
    channels: int = BUNDLED_INPUT_CHANNELS,
    preserve_aspect: bool = False,
    preprocessing_version: str = BUNDLED_PREPROCESSING_VERSION,
) -> PreprocessedImage:
    """Decode bytes once and normalize deterministically for model inference."""
    import numpy as np
    from PIL import Image, ImageOps

    with Image.open(io.BytesIO(payload)) as raw_image:
        original_width, original_height = raw_image.size
        original_mode = raw_image.mode
        # Honor EXIF orientation if present before stripping metadata.
        oriented = ImageOps.exif_transpose(raw_image)
        converted = oriented.convert('L' if channels == 1 else 'RGB')

        if preserve_aspect:
            resized = ImageOps.pad(
                converted,
                target_size,
                method=Image.Resampling.BILINEAR,
                color=0,
            )
        else:
            resized = converted.resize(target_size, Image.Resampling.BILINEAR)

        array = np.asarray(resized, dtype=np.float32) / 255.0

    if channels == 1 and array.ndim == 2:
        array = np.expand_dims(array, axis=-1)
    elif channels == 3 and array.ndim == 2:
        array = np.stack([array, array, array], axis=-1)

    if not np.all(np.isfinite(array)):
        raise ValueError('Preprocessed image tensor contains non-finite values.')

    tensor = np.expand_dims(array, axis=0).astype(np.float32)
    stats = {
        'min': round(float(tensor.min()), 6),
        'max': round(float(tensor.max()), 6),
        'mean': round(float(tensor.mean()), 6),
        'std': round(float(tensor.std()), 6),
    }

    return PreprocessedImage(
        tensor=tensor,
        original_width=original_width,
        original_height=original_height,
        original_mode=original_mode,
        target_size=target_size,
        channels=channels,
        preprocessing_version=preprocessing_version,
        aspect_preserved=preserve_aspect,
        stats=stats,
    )
