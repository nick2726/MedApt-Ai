"""Technical image-quality checks for the analysis boundary.

These checks are engineering heuristics, not a clinically validated quality model.
Unsupported-view, orientation, artifact, and non-chest detection remain explicit
``not_evaluated`` states until a validated detector is available.
"""

from __future__ import annotations

import io
import os
from typing import Any


MIN_DIMENSION = 128
MIN_SHARPNESS = 8.0
MIN_MEAN_INTENSITY = 0.05
MAX_MEAN_INTENSITY = 0.95
MAX_CLIPPED_RATIO = 0.20
MIN_STD = 0.02
MAX_UPLOAD_BYTES = int(os.getenv('XRAY_MAX_UPLOAD_BYTES', str(10 * 1024 * 1024)))
MAX_PIXEL_COUNT = int(os.getenv('XRAY_MAX_PIXEL_COUNT', str(25_000_000)))


def _check(status: str) -> str:
    return status


def evaluate_scan_quality(image_file) -> dict[str, Any]:
    """Evaluate technical usability before inference and reset the file pointer."""
    import numpy as np
    from PIL import Image, UnidentifiedImageError

    declared_size = int(getattr(image_file, 'size', 0) or 0)
    if declared_size > MAX_UPLOAD_BYTES:
        try:
            image_file.seek(0)
        except Exception:
            pass
        return {
            'status': 'failed',
            'message': 'The uploaded file exceeds the configured size limit.',
            'reasons': [f'Upload is larger than {MAX_UPLOAD_BYTES} bytes.'],
            'metrics': {'declaredSize': declared_size, 'maxUploadBytes': MAX_UPLOAD_BYTES},
            'checks': {
                'readable': 'not_evaluated',
                'blur': 'not_evaluated',
                'exposure': 'not_evaluated',
                'dimensions': 'not_evaluated',
                'orientation': 'not_evaluated',
                'chestView': 'not_evaluated',
                'nonChestImage': 'not_evaluated',
            },
        }
    try:
        image_file.seek(0)
        payload = image_file.read()
        image_file.seek(0)
        image = Image.open(io.BytesIO(payload))
        image.load()
        width, height = image.size
        if width * height > MAX_PIXEL_COUNT:
            return {
                'status': 'failed',
                'message': 'The uploaded image exceeds the configured pixel limit.',
                'reasons': [f'Image contains more than {MAX_PIXEL_COUNT} pixels.'],
                'metrics': {'width': width, 'height': height, 'maxPixelCount': MAX_PIXEL_COUNT},
                'checks': {
                    'readable': True,
                    'blur': 'not_evaluated',
                    'exposure': 'not_evaluated',
                    'dimensions': 'failed',
                    'orientation': 'not_evaluated',
                    'chestView': 'not_evaluated',
                    'nonChestImage': 'not_evaluated',
                },
            }
        grayscale = image.convert("L")
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        try:
            image_file.seek(0)
        except Exception:
            pass
        return {
            "status": "failed",
            "message": "The uploaded file could not be decoded as an image.",
            "reasons": ["Unreadable or unsupported image encoding."],
            "metrics": {},
            "checks": {
                "readable": False,
                "blur": "not_evaluated",
                "exposure": "not_evaluated",
                "dimensions": "not_evaluated",
                "orientation": "not_evaluated",
                "chestView": "not_evaluated",
                "nonChestImage": "not_evaluated",
            },
        }

    array = np.asarray(grayscale, dtype=np.float32) / 255.0
    height, width = array.shape
    aspect_ratio = width / height if height else 0.0
    mean_intensity = float(array.mean()) if array.size else 0.0
    std_intensity = float(array.std()) if array.size else 0.0
    clipped_ratio = float(((array <= 0.01) | (array >= 0.99)).mean()) if array.size else 1.0

    # A dependency-free approximation of Laplacian variance. It is a technical
    # sharpness signal only, not a clinical image-quality score.
    if height >= 3 and width >= 3:
        laplacian = (
            array[1:-1, :-2]
            + array[1:-1, 2:]
            + array[:-2, 1:-1]
            + array[2:, 1:-1]
            - 4 * array[1:-1, 1:-1]
        )
        sharpness = float(np.var(laplacian) * (255.0 ** 2))
    else:
        sharpness = 0.0

    reasons: list[str] = []
    dimensions_status = "passed"
    if width < MIN_DIMENSION or height < MIN_DIMENSION or aspect_ratio < 0.5 or aspect_ratio > 2.0:
        dimensions_status = "failed"
        reasons.append("Image dimensions or aspect ratio are outside the technical acceptance range.")
    elif aspect_ratio < 0.65 or aspect_ratio > 1.6:
        dimensions_status = "needs_review"
        reasons.append("Image aspect ratio is unusual and requires review.")

    blur_status = "passed" if sharpness >= MIN_SHARPNESS else "failed"
    if blur_status == "failed":
        reasons.append("Image sharpness is below the technical blur threshold.")

    exposure_status = "passed"
    if mean_intensity < MIN_MEAN_INTENSITY or mean_intensity > MAX_MEAN_INTENSITY:
        exposure_status = "failed"
        reasons.append("Image exposure is outside the technical intensity range.")
    elif clipped_ratio > MAX_CLIPPED_RATIO:
        exposure_status = "needs_review"
        reasons.append("A high proportion of pixels are clipped at the intensity limits.")

    if std_intensity < MIN_STD:
        reasons.append("Image is nearly uniform and may be empty or unusable.")
        exposure_status = "failed"

    failed = dimensions_status == "failed" or blur_status == "failed" or exposure_status == "failed"
    needs_review = dimensions_status == "needs_review" or exposure_status == "needs_review"
    if failed:
        status = "failed"
        message = "Technical image-quality checks failed; inference was not run."
    elif needs_review:
        status = "needs_review"
        message = "Technical image-quality checks raised a warning; inference was run but requires explicit clinician review."
    else:
        status = "passed"
        message = "Technical image-quality checks passed; this is not clinical quality validation."

    return {
        "status": status,
        "message": message,
        "reasons": reasons,
        "metrics": {
            "width": width,
            "height": height,
            "aspectRatio": round(aspect_ratio, 4),
            "sharpness": round(sharpness, 4),
            "meanIntensity": round(mean_intensity, 4),
            "clippedPixelRatio": round(clipped_ratio, 4),
        },
        "checks": {
            "readable": True,
            "blur": blur_status,
            "exposure": exposure_status,
            "dimensions": dimensions_status,
            "orientation": "not_evaluated",
            "chestView": "not_evaluated",
            "nonChestImage": "not_evaluated",
        },
    }
