# Intelligent Scan Quality Guardian (`ScanQualityGuardian`)

Module: `backend/core/imaging_service/quality_guardian.py` (with compatibility facade `quality_gate.py`).

> [!IMPORTANT]
> All checks in `ScanQualityGuardian` are deterministic **engineering image heuristics**, **not** a clinically validated radiographic quality assessment model or anatomical view classifier.

## Multi-Stage Screening Architecture

```mermaid
stateDiagram-v2
    [*] --> StageA: "Technical File Validation"
    StageA --> unsupported_input: "Empty, corrupt, oversize, bad magic bytes/extension, <128px"
    StageA --> StageB: "Decoded OK"
    StageB --> StageC: "Image Quality Metrics Computed"
    StageC --> unsupported_input: "Chroma divergence / >5% saturated pixels (color photo)"
    StageC --> manual_review_required: "Bimodal/synthetic histogram or edge anomalies"
    StageC --> StageD: "Achromatic grayscale passed"
    StageD --> insufficient_image_quality: "Severe blur, extreme under/overexposure, flat contrast"
    StageD --> quality_concerns_detected: "Multiple moderate warnings"
    StageD --> manual_review_required: "Single moderate warning (e.g., <224px or cropping)"
    StageD --> technical_checks_passed: "All heuristic checks within bounds"
```

## Stage Details & Exact Thresholds

### Stage A — Technical File & Container Validation
- **Size Limit**: Rejects empty files (`0 B`) or files exceeding `XRAY_MAX_UPLOAD_BYTES` (default `10 MB`).
- **Magic-Byte Signature & Extension Consistency**: Inspects actual header bytes (`PNG` `\x89PNG\r\n\x1a\n` or `JPEG` `\xff\xd8\xff`) and blocks mismatched file extensions (e.g., PNG renamed `.exe` or `.jpg`).
- **Container & Pixel Bomb Protection**: Runs `Image.verify()`, rejects images exceeding `XRAY_MAX_PIXEL_COUNT` (`25,000,000` pixels), and enforces minimum dimension `128x128` (`MIN_DIMENSION = 128`). Images between `128px` and `224px` (`RECOMMENDED_MIN_DIMENSION = 224`) generate a warning requiring human review.

### Stage B — Image Quality Heuristics
- **Sharpness / Blur**: Laplacian-like second-difference variance (`MIN_SHARPNESS = 8.0` reject, `WARN_SHARPNESS = 20.0` warn).
- **Exposure**: Mean normalized luminance (`MIN_MEAN_INTENSITY = 0.05`, `MAX_MEAN_INTENSITY = 0.95`; warn `< 0.12` or `> 0.85`) and clipped pixel fraction (`MAX_CLIPPED_RATIO = 0.20`).
- **Contrast**: Standard deviation (`MIN_STD = 0.02`) and P5–P95 dynamic range (`WARN_LOW_CONTRAST_RANGE = 0.25`).
- **Noise**: High-frequency residual MAD estimate (`MAX_NOISE_RESIDUAL = 0.18`).
- **Truncation & Artifacts**: Border bright-pixel ratio (`MIN_BORDER_CLIP_RATIO_FOR_TRUNCATION = 0.72`) and histogram banding checks.

### Stage C — Domain & Out-of-Distribution Heuristics
- **Color Domain Check**: Computes inter-channel mean divergence (`MAX_COLOR_DIVERGENCE = 0.06`) and saturated HSV pixel fraction (`MAX_SATURATED_PIXEL_RATIO = 0.05`) to block non-medical RGB photography.
- **Synthetic / Screenshot Bimodal Check**: Flags images where `> 92%` (`MAX_BINARY_EXTREME_RATIO = 0.92`) of pixels lie in extreme binary black/white bands.

### Stage D — Quality Decision Engine (6 Supported States)

| Decision State | Legacy Status (`qualityStatus.status`) | `inferenceAllowed` | `humanReviewRequired` |
|---|---|---|---|
| `technical_checks_passed` | `passed` | `true` | `true` (prototype safety) |
| `manual_review_required` | `needs_review` | `true` | `true` |
| `quality_concerns_detected` | `needs_review` | `true` | `true` |
| `assessment_inconclusive` | `needs_review` | `true` | `true` |
| `insufficient_image_quality` | `failed` | `false` (model blocked) | `true` |
| `unsupported_input` | `failed` | `false` (model blocked) | `true` |
