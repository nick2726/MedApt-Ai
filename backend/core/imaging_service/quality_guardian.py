"""Intelligent Scan Quality Guardian (Multi-Stage Quality & Domain Screening).

Stage A: Technical Validation (size, magic bytes, extension match, container verify, dimensions).
Stage B: Image Quality Assessment (blur, underexposure, overexposure, contrast, noise, truncation, artifacts).
Stage C: Domain Screening (achromatic radiograph check, synthetic/screenshot bimodal check, OOD heuristics).
Stage D: Quality Decision Engine (structured states, severity, methodology, limitations, inference gate).

IMPORTANT: All checks in Stages B and C are deterministic engineering heuristics, NOT a
clinically validated quality model or diagnostic view classifier.
"""

from __future__ import annotations

import io
import os
from dataclasses import asdict, dataclass
from typing import Any


def _safe_int_env(name: str, default: int) -> int:
    try:
        return max(1024, int(os.getenv(name, str(default))))
    except (TypeError, ValueError):
        return default


MAX_UPLOAD_BYTES = _safe_int_env('XRAY_MAX_UPLOAD_BYTES', 10 * 1024 * 1024)
MAX_PIXEL_COUNT = _safe_int_env('XRAY_MAX_PIXEL_COUNT', 25_000_000)

MIN_DIMENSION = 128
RECOMMENDED_MIN_DIMENSION = 224
MIN_SHARPNESS = 8.0
WARN_SHARPNESS = 20.0
MIN_MEAN_INTENSITY = 0.05
MAX_MEAN_INTENSITY = 0.95
WARN_LOW_EXPOSURE = 0.12
WARN_HIGH_EXPOSURE = 0.85
MAX_CLIPPED_RATIO = 0.20
MIN_STD = 0.02
WARN_LOW_CONTRAST_RANGE = 0.25
MAX_NOISE_RESIDUAL = 0.18
MAX_COLOR_DIVERGENCE = 0.06
MAX_SATURATED_PIXEL_RATIO = 0.05
MAX_BINARY_EXTREME_RATIO = 0.92
MIN_BORDER_CLIP_RATIO_FOR_TRUNCATION = 0.72

ALLOWED_IMAGE_FORMATS = frozenset({'PNG', 'JPEG'})
EXTENSION_TO_FORMAT = {
    '.png': 'PNG',
    '.jpg': 'JPEG',
    '.jpeg': 'JPEG',
}

DECISION_STATES = frozenset({
    'technical_checks_passed',
    'quality_concerns_detected',
    'insufficient_image_quality',
    'unsupported_input',
    'assessment_inconclusive',
    'manual_review_required',
})


@dataclass(frozen=True)
class QualityIssue:
    code: str
    stage: str
    severity: str  # 'info' | 'warning' | 'critical'
    message: str

    def to_dict(self) -> dict[str, str]:
        return asdict(self)


def _detect_magic_format(payload: bytes) -> str | None:
    if payload.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'PNG'
    if payload.startswith(b'\xff\xd8\xff'):
        return 'JPEG'
    return None


def _base_checks(*, readable: str | bool = 'not_evaluated', dimensions: str = 'not_evaluated') -> dict[str, Any]:
    return {
        'readable': readable,
        'extensionMatch': 'not_evaluated',
        'blur': 'not_evaluated',
        'exposure': 'not_evaluated',
        'contrast': 'not_evaluated',
        'noise': 'not_evaluated',
        'truncation': 'not_evaluated',
        'artifacts': 'not_evaluated',
        'dimensions': dimensions,
        'colorDomainHeuristic': 'not_evaluated',
        'orientation': 'not_evaluated',
        'chestView': 'not_evaluated',
        'nonChestImage': 'not_evaluated',
    }


class ScanQualityGuardian:
    """Modular 4-stage technical, perceptual, and heuristic domain gate."""

    METHODOLOGY = (
        'Deterministic signal-processing heuristics (container verification, Laplacian variance sharpness, '
        'intensity histograms, P5-P95 contrast range, local noise residual MAD, border gradient energy, '
        'and RGB chroma divergence). Not a clinically validated quality or modality classifier.'
    )
    LIMITATIONS = (
        'Technical heuristics do not verify clinical radiograph positioning (PA/AP vs lateral), inspiration depth, or anatomy.',
        'Grayscale non-chest radiographs (e.g., limb or spine X-rays) cannot be reliably excluded without a validated domain detector.',
        'Heuristic domain checks may still pass atypical monochrome medical scans; clinician verification remains mandatory.',
    )

    @classmethod
    def evaluate(cls, image_file) -> dict[str, Any]:
        """Run Stages A -> B -> C -> D and return structured assessment + raw bytes."""
        payload, stage_a = cls._stage_a_technical(image_file)
        if not stage_a['passed']:
            return stage_a['result']

        decoded_rgb = stage_a['rgb_array']
        decoded_gray = stage_a['gray_array']
        detected_format = stage_a['format']
        width, height = stage_a['width'], stage_a['height']
        issues: list[QualityIssue] = list(stage_a['issues'])
        checks = dict(stage_a['checks'])

        stage_b_metrics, stage_b_issues, stage_b_checks = cls._stage_b_image_quality(decoded_gray, width, height)
        issues.extend(stage_b_issues)
        checks.update(stage_b_checks)

        stage_c_metrics, stage_c_issues, stage_c_checks = cls._stage_c_domain(decoded_rgb, decoded_gray)
        issues.extend(stage_c_issues)
        checks.update(stage_c_checks)

        metrics = {
            'width': width,
            'height': height,
            'format': detected_format,
            **stage_a['metrics'],
            **stage_b_metrics,
            **stage_c_metrics,
        }
        result = cls._stage_d_decision(issues=issues, metrics=metrics, checks=checks)
        result['_payload'] = payload  # Internal handoff to avoid re-reading upload stream
        return result

    @classmethod
    def _stage_a_technical(cls, image_file) -> tuple[bytes, dict[str, Any]]:
        import numpy as np
        from PIL import Image, UnidentifiedImageError

        issues: list[QualityIssue] = []
        checks = _base_checks()
        declared_size = int(getattr(image_file, 'size', 0) or 0)
        if declared_size > MAX_UPLOAD_BYTES:
            cls._safe_seek_zero(image_file)
            issues.append(QualityIssue(
                code='file_too_large',
                stage='stage_a_technical',
                severity='critical',
                message=f'Upload exceeds the {MAX_UPLOAD_BYTES} byte limit.',
            ))
            return b'', {
                'passed': False,
                'result': cls._stage_d_decision(
                    issues=issues,
                    metrics={'declaredSize': declared_size, 'maxUploadBytes': MAX_UPLOAD_BYTES},
                    checks=checks,
                    override_state='unsupported_input',
                    override_message='The uploaded file exceeds the configured size limit.',
                ),
            }

        try:
            image_file.seek(0)
            payload = image_file.read(MAX_UPLOAD_BYTES + 1)
            image_file.seek(0)
        except Exception:
            issues.append(QualityIssue(
                code='unreadable_stream',
                stage='stage_a_technical',
                severity='critical',
                message='Unable to read uploaded file stream.',
            ))
            checks['readable'] = False
            return b'', {
                'passed': False,
                'result': cls._stage_d_decision(
                    issues=issues,
                    metrics={},
                    checks=checks,
                    override_state='unsupported_input',
                    override_message='The uploaded file stream could not be read.',
                ),
            }

        if len(payload) > MAX_UPLOAD_BYTES:
            issues.append(QualityIssue(
                code='file_too_large',
                stage='stage_a_technical',
                severity='critical',
                message=f'Upload exceeds the {MAX_UPLOAD_BYTES} byte limit.',
            ))
            return b'', {
                'passed': False,
                'result': cls._stage_d_decision(
                    issues=issues,
                    metrics={'actualSize': len(payload), 'maxUploadBytes': MAX_UPLOAD_BYTES},
                    checks=checks,
                    override_state='unsupported_input',
                    override_message='The uploaded file exceeds the configured size limit.',
                ),
            }

        if not payload:
            issues.append(QualityIssue(
                code='empty_file',
                stage='stage_a_technical',
                severity='critical',
                message='Uploaded image payload contains zero bytes.',
            ))
            checks['readable'] = False
            return b'', {
                'passed': False,
                'result': cls._stage_d_decision(
                    issues=issues,
                    metrics={},
                    checks=checks,
                    override_state='unsupported_input',
                    override_message='The uploaded file is empty.',
                ),
            }

        magic_format = _detect_magic_format(payload)
        if magic_format is None:
            issues.append(QualityIssue(
                code='invalid_magic_bytes',
                stage='stage_a_technical',
                severity='critical',
                message='File signature does not match PNG or JPEG magic bytes.',
            ))
            checks['readable'] = False
            return b'', {
                'passed': False,
                'result': cls._stage_d_decision(
                    issues=issues,
                    metrics={},
                    checks=checks,
                    override_state='unsupported_input',
                    override_message='Unsupported image content. Only PNG and JPEG images are accepted.',
                ),
            }

        file_name = str(getattr(image_file, 'name', '') or '').strip().lower()
        _, ext = os.path.splitext(file_name)
        expected_fmt_from_ext = EXTENSION_TO_FORMAT.get(ext) if ext else None
        if ext and expected_fmt_from_ext is None:
            issues.append(QualityIssue(
                code='invalid_file_extension',
                stage='stage_a_technical',
                severity='critical',
                message=f'File extension "{ext}" is unsupported; expected .png, .jpg, or .jpeg.',
            ))
            checks['extensionMatch'] = 'failed'
            checks['readable'] = False
            return b'', {
                'passed': False,
                'result': cls._stage_d_decision(
                    issues=issues,
                    metrics={},
                    checks=checks,
                    override_state='unsupported_input',
                    override_message='Unsupported file extension.',
                ),
            }
        if expected_fmt_from_ext and expected_fmt_from_ext != magic_format:
            issues.append(QualityIssue(
                code='extension_format_mismatch',
                stage='stage_a_technical',
                severity='warning',
                message=f'File extension "{ext}" does not match detected container format {magic_format}.',
            ))
            checks['extensionMatch'] = 'needs_review'
        else:
            checks['extensionMatch'] = 'passed'

        try:
            Image.MAX_IMAGE_PIXELS = MAX_PIXEL_COUNT
            with Image.open(io.BytesIO(payload)) as probe:
                detected_format = (probe.format or '').upper()
                width, height = probe.size
                if detected_format not in ALLOWED_IMAGE_FORMATS:
                    issues.append(QualityIssue(
                        code='unsupported_format',
                        stage='stage_a_technical',
                        severity='critical',
                        message=f'Detected image format {detected_format or "unknown"} is not allowed.',
                    ))
                    checks['readable'] = False
                    return b'', {
                        'passed': False,
                        'result': cls._stage_d_decision(
                            issues=issues,
                            metrics={},
                            checks=checks,
                            override_state='unsupported_input',
                            override_message='Unsupported image format. Only PNG and JPEG images are accepted.',
                        ),
                    }
                if width * height > MAX_PIXEL_COUNT:
                    issues.append(QualityIssue(
                        code='pixel_limit_exceeded',
                        stage='stage_a_technical',
                        severity='critical',
                        message=f'Image contains more than {MAX_PIXEL_COUNT} pixels.',
                    ))
                    checks['readable'] = True
                    checks['dimensions'] = 'failed'
                    return b'', {
                        'passed': False,
                        'result': cls._stage_d_decision(
                            issues=issues,
                            metrics={'width': width, 'height': height, 'maxPixelCount': MAX_PIXEL_COUNT},
                            checks=checks,
                            override_state='unsupported_input',
                            override_message='The uploaded image exceeds the configured pixel limit.',
                        ),
                    }
                probe.verify()

            with Image.open(io.BytesIO(payload)) as image:
                image.load()
                rgb_array = np.asarray(image.convert('RGB'), dtype=np.float32) / 255.0
                gray_array = np.asarray(image.convert('L'), dtype=np.float32) / 255.0
        except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError):
            cls._safe_seek_zero(image_file)
            issues.append(QualityIssue(
                code='corrupted_image',
                stage='stage_a_technical',
                severity='critical',
                message='Unreadable, corrupted, or unsupported image encoding.',
            ))
            checks['readable'] = False
            return b'', {
                'passed': False,
                'result': cls._stage_d_decision(
                    issues=issues,
                    metrics={},
                    checks=checks,
                    override_state='unsupported_input',
                    override_message='The uploaded file could not be decoded as a valid PNG or JPEG image.',
                ),
            }

        checks['readable'] = True
        aspect_ratio = width / height if height else 0.0
        if width < MIN_DIMENSION or height < MIN_DIMENSION or aspect_ratio < 0.5 or aspect_ratio > 2.0:
            checks['dimensions'] = 'failed'
            issues.append(QualityIssue(
                code='insufficient_dimensions',
                stage='stage_a_technical',
                severity='critical',
                message='Image dimensions or aspect ratio are outside the technical acceptance range.',
            ))
        elif width < RECOMMENDED_MIN_DIMENSION or height < RECOMMENDED_MIN_DIMENSION or aspect_ratio < 0.65 or aspect_ratio > 1.6:
            checks['dimensions'] = 'needs_review'
            issues.append(QualityIssue(
                code='suboptimal_dimensions',
                stage='stage_a_technical',
                severity='warning',
                message='Image resolution or aspect ratio is below recommended dimensions (224px) or unusual.',
            ))
        else:
            checks['dimensions'] = 'passed'

        return payload, {
            'passed': True,
            'rgb_array': rgb_array,
            'gray_array': gray_array,
            'format': detected_format,
            'width': width,
            'height': height,
            'issues': issues,
            'checks': checks,
            'metrics': {
                'fileSizeBytes': len(payload),
                'aspectRatio': round(aspect_ratio, 4),
            },
        }

    @classmethod
    def _stage_b_image_quality(cls, array, width: int, height: int):
        import numpy as np

        issues: list[QualityIssue] = []
        checks: dict[str, str] = {}

        mean_intensity = float(array.mean()) if array.size else 0.0
        std_intensity = float(array.std()) if array.size else 0.0
        p5, p95 = np.percentile(array, [5, 95]) if array.size else (0.0, 0.0)
        contrast_range = float(p95 - p5)
        dark_clipped = float((array <= 0.01).mean()) if array.size else 1.0
        bright_clipped = float((array >= 0.99).mean()) if array.size else 1.0
        clipped_ratio = dark_clipped + bright_clipped

        # Blur: Laplacian variance
        if height >= 3 and width >= 3:
            laplacian = (
                array[1:-1, :-2]
                + array[1:-1, 2:]
                + array[:-2, 1:-1]
                + array[2:, 1:-1]
                - 4 * array[1:-1, 1:-1]
            )
            sharpness = float(np.var(laplacian) * (255.0 ** 2))
            # High-frequency local noise estimate via median absolute deviation of Laplacian
            noise_mad = float(np.median(np.abs(laplacian)) * 1.4826)
        else:
            sharpness = 0.0
            noise_mad = 0.0

        # Blur evaluation
        if sharpness < MIN_SHARPNESS:
            checks['blur'] = 'failed'
            issues.append(QualityIssue(
                code='severe_blur',
                stage='stage_b_quality',
                severity='critical',
                message='Image sharpness is below the technical blur threshold.',
            ))
        elif sharpness < WARN_SHARPNESS:
            checks['blur'] = 'needs_review'
            issues.append(QualityIssue(
                code='moderate_blur',
                stage='stage_b_quality',
                severity='warning',
                message='Image exhibits low sharpness and may be motion-blurred.',
            ))
        else:
            checks['blur'] = 'passed'

        # Exposure evaluation
        if mean_intensity < MIN_MEAN_INTENSITY:
            checks['exposure'] = 'failed'
            issues.append(QualityIssue(
                code='severe_underexposure',
                stage='stage_b_quality',
                severity='critical',
                message='Image is severely underexposed.',
            ))
        elif mean_intensity > MAX_MEAN_INTENSITY:
            checks['exposure'] = 'failed'
            issues.append(QualityIssue(
                code='severe_overexposure',
                stage='stage_b_quality',
                severity='critical',
                message='Image is severely overexposed.',
            ))
        elif mean_intensity < WARN_LOW_EXPOSURE or mean_intensity > WARN_HIGH_EXPOSURE or clipped_ratio > MAX_CLIPPED_RATIO:
            checks['exposure'] = 'needs_review'
            issues.append(QualityIssue(
                code='exposure_warning',
                stage='stage_b_quality',
                severity='warning',
                message='Exposure is near intensity extremes or has high clipped pixel ratio.',
            ))
        else:
            checks['exposure'] = 'passed'

        # Contrast & uniformity
        if std_intensity < MIN_STD:
            checks['contrast'] = 'failed'
            checks['exposure'] = 'failed'
            issues.append(QualityIssue(
                code='uniform_image',
                stage='stage_b_quality',
                severity='critical',
                message='Image is nearly uniform and may be empty or unusable.',
            ))
        elif contrast_range < WARN_LOW_CONTRAST_RANGE:
            checks['contrast'] = 'needs_review'
            issues.append(QualityIssue(
                code='low_contrast',
                stage='stage_b_quality',
                severity='warning',
                message='Image dynamic contrast range (P5-P95) is narrow.',
            ))
        else:
            checks['contrast'] = 'passed'

        # Excessive noise heuristic
        if noise_mad > MAX_NOISE_RESIDUAL:
            checks['noise'] = 'needs_review'
            issues.append(QualityIssue(
                code='high_noise',
                stage='stage_b_quality',
                severity='warning',
                message='Elevated high-frequency spatial noise detected.',
            ))
        else:
            checks['noise'] = 'passed'

        # Potential truncation / cropping heuristic:
        # Check if high-intensity non-background anatomical structure extends flush against >=3 borders.
        if height >= 16 and width >= 16:
            borders = [array[0, :], array[-1, :], array[:, 0], array[:, -1]]
            active_borders = sum(float((b > 0.25).mean()) > MIN_BORDER_CLIP_RATIO_FOR_TRUNCATION for b in borders)
            if active_borders >= 3:
                checks['truncation'] = 'needs_review'
                issues.append(QualityIssue(
                    code='potential_truncation',
                    stage='stage_b_quality',
                    severity='warning',
                    message='Bright intensity extends across multiple image borders; scan may be cropped or truncated.',
                ))
            else:
                checks['truncation'] = 'passed'
        else:
            checks['truncation'] = 'not_evaluated'

        # Artifact heuristic: zero-variance horizontal/vertical scanline bands across >=15% of rows/cols
        if height >= 16 and width >= 16:
            row_stds = np.std(array, axis=1)
            col_stds = np.std(array, axis=0)
            dead_band_ratio = float(max((row_stds < 1e-4).mean(), (col_stds < 1e-4).mean()))
            if dead_band_ratio > 0.35:
                checks['artifacts'] = 'needs_review'
                issues.append(QualityIssue(
                    code='banding_artifact',
                    stage='stage_b_quality',
                    severity='warning',
                    message='Large uniform horizontal/vertical bands detected (possible collimator or transmission artifact).',
                ))
            else:
                checks['artifacts'] = 'passed'
        else:
            checks['artifacts'] = 'not_evaluated'

        metrics = {
            'sharpness': round(sharpness, 4),
            'meanIntensity': round(mean_intensity, 4),
            'stdIntensity': round(std_intensity, 4),
            'contrastRangeP5P95': round(contrast_range, 4),
            'clippedPixelRatio': round(clipped_ratio, 4),
            'noiseEstimateMad': round(noise_mad, 4),
        }
        return metrics, issues, checks

    @classmethod
    def _stage_c_domain(cls, rgb_array, gray_array):
        import numpy as np

        issues: list[QualityIssue] = []
        checks: dict[str, str] = {
            'orientation': 'not_evaluated',
            'chestView': 'not_evaluated',
            'nonChestImage': 'not_evaluated',
        }

        # Check 1: Color / natural photo rejection (radiographs are achromatic).
        r, g, b = rgb_array[:, :, 0], rgb_array[:, :, 1], rgb_array[:, :, 2]
        channel_diff = (np.abs(r - g) + np.abs(g - b) + np.abs(r - b)) / 3.0
        mean_chroma_divergence = float(channel_diff.mean())
        max_channel = np.maximum(np.maximum(r, g), b)
        min_channel = np.minimum(np.minimum(r, g), b)
        saturation = np.where(max_channel > 1e-5, (max_channel - min_channel) / np.maximum(max_channel, 1e-5), 0.0)
        saturated_ratio = float((saturation > 0.25).mean())

        # Check 2: Extreme bimodal synthetic graphic / screenshot detection
        extreme_binary_ratio = float(((gray_array <= 0.05) | (gray_array >= 0.95)).mean())
        quantized_levels = int(len(np.unique((gray_array * 255).astype(np.uint8))))

        if mean_chroma_divergence > MAX_COLOR_DIVERGENCE or saturated_ratio > MAX_SATURATED_PIXEL_RATIO:
            checks['colorDomainHeuristic'] = 'failed'
            checks['nonChestImage'] = 'failed'
            issues.append(QualityIssue(
                code='non_medical_color_image',
                stage='stage_c_domain',
                severity='critical',
                message='Significant RGB color saturation detected; chest radiographs must be achromatic grayscale scans.',
            ))
        elif quantized_levels < 16 or extreme_binary_ratio > MAX_BINARY_EXTREME_RATIO:
            checks['colorDomainHeuristic'] = 'failed'
            checks['nonChestImage'] = 'failed'
            issues.append(QualityIssue(
                code='synthetic_or_screenshot_ood',
                stage='stage_c_domain',
                severity='critical',
                message='Image exhibits extreme bimodal or low-bit-depth distribution consistent with a graphic/screenshot rather than a radiograph.',
            ))
        else:
            checks['colorDomainHeuristic'] = 'passed'

        metrics = {
            'meanChromaDivergence': round(mean_chroma_divergence, 4),
            'saturatedPixelRatio': round(saturated_ratio, 4),
            'quantizedGrayLevels': quantized_levels,
            'extremeBinaryRatio': round(extreme_binary_ratio, 4),
        }
        return metrics, issues, checks

    @classmethod
    def _stage_d_decision(
        cls,
        *,
        issues: list[QualityIssue],
        metrics: dict[str, Any],
        checks: dict[str, Any],
        override_state: str | None = None,
        override_message: str | None = None,
    ) -> dict[str, Any]:
        has_critical = any(issue.severity == 'critical' for issue in issues)
        has_warning = any(issue.severity == 'warning' for issue in issues)
        domain_failed = any(issue.stage == 'stage_c_domain' and issue.severity == 'critical' for issue in issues)

        if override_state:
            decision_state = override_state
        elif domain_failed:
            decision_state = 'unsupported_input'
        elif has_critical:
            decision_state = 'insufficient_image_quality'
        elif has_warning:
            # Distinguish extension/truncation/ambiguity requiring manual review vs general quality concerns.
            needs_manual = any(
                issue.code in {'extension_format_mismatch', 'potential_truncation', 'banding_artifact', 'suboptimal_dimensions'}
                for issue in issues
            )
            decision_state = 'manual_review_required' if needs_manual else 'quality_concerns_detected'
        else:
            decision_state = 'technical_checks_passed'

        if decision_state in {'unsupported_input', 'insufficient_image_quality'}:
            legacy_status = 'failed'
            severity = 'critical'
            inference_allowed = False
            human_review_required = True
            default_msg = (
                'Unsupported or out-of-domain input detected; inference was blocked.'
                if decision_state == 'unsupported_input'
                else 'Technical image-quality checks failed; inference was not run.'
            )
        elif decision_state in {'quality_concerns_detected', 'manual_review_required', 'assessment_inconclusive'}:
            legacy_status = 'needs_review'
            severity = 'warning'
            inference_allowed = True
            human_review_required = True
            default_msg = 'Technical image-quality checks raised warnings; inference requires explicit clinician review.'
        else:
            legacy_status = 'passed'
            severity = 'none'
            inference_allowed = True
            human_review_required = False
            default_msg = 'Technical image-quality checks passed; this is not clinical quality validation.'

        return {
            'status': legacy_status,
            'decisionState': decision_state,
            'severity': severity,
            'inferenceAllowed': inference_allowed,
            'humanReviewRequired': human_review_required,
            'clinicallyValidatedQualityModel': False,
            'methodology': cls.METHODOLOGY,
            'limitations': list(cls.LIMITATIONS),
            'message': override_message or default_msg,
            'reasons': [issue.message for issue in issues],
            'issues': [issue.to_dict() for issue in issues],
            'metrics': metrics,
            'checks': checks,
        }

    @staticmethod
    def _safe_seek_zero(image_file):
        try:
            image_file.seek(0)
        except Exception:
            pass
