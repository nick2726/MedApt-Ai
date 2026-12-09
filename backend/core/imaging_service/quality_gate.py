"""Technical image-quality checks facade backed by ScanQualityGuardian."""

from __future__ import annotations

from typing import Any

from .quality_guardian import MAX_PIXEL_COUNT, MAX_UPLOAD_BYTES, ScanQualityGuardian

__all__ = ['MAX_UPLOAD_BYTES', 'MAX_PIXEL_COUNT', 'evaluate_scan_quality']


def evaluate_scan_quality(image_file) -> dict[str, Any]:
    """Evaluate content validity, technical quality, and heuristic domain checks."""
    result = ScanQualityGuardian.evaluate(image_file)
    result.pop('_payload', None)
    return result
