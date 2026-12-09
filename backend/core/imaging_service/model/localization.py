"""Explainable AI attribution methods (Grad-CAM, Grad-CAM++, Occlusion, Integrated Gradients).

Visual attributions are exploratory model diagnostics only. They must never be
presented as validated anatomical segmentations or lesion boundaries.
"""

from __future__ import annotations

import base64
import io
import logging
import time
from typing import Any

from .model_predict import _prepare_image

logger = logging.getLogger(__name__)

EXPLANATION_LIMITATIONS = (
    'Attribution heatmaps reflect model sensitivity to input pixels and are NOT validated lesion boundaries or segmentation masks.',
    'Low-resolution feature maps (e.g. 5x5 on the last convolutional layer) yield coarse spatial localization.',
    'Attribution agreement across methods does not prove clinical correctness or causal pathology.',
)


def _last_convolutional_layer(model):
    for layer in reversed(getattr(model, 'layers', [])):
        layer_name = layer.__class__.__name__.lower()
        if 'conv' not in layer_name:
            continue
        output_shape = getattr(layer, 'output_shape', None)
        if output_shape is None:
            try:
                output_shape = tuple(layer.output.shape)
            except Exception:
                continue
        try:
            rank = len(tuple(output_shape))
        except TypeError:
            rank = 0
        if rank == 4:
            return layer
    return None


def _encode_heatmap_png(cam_norm, target_size: tuple[int, int]) -> str:
    """Render normalized [0, 1] 2D attribution map into an RGBA PNG data URL."""
    import numpy as np
    from PIL import Image

    clipped = np.clip(np.asarray(cam_norm, dtype=np.float32), 0.0, 1.0)
    gray = Image.fromarray((clipped * 255.0).astype(np.uint8), mode='L').resize(
        target_size, Image.Resampling.BILINEAR
    )
    val = np.asarray(gray, dtype=np.float32) / 255.0

    # Smooth thermal ramp (cyan -> yellow -> orange -> red) with intensity-proportional alpha
    r = np.clip(val * 2.0, 0.0, 1.0) * 255.0
    g = np.clip(np.where(val < 0.5, val * 2.0, (1.0 - val) * 2.0), 0.0, 1.0) * 230.0
    b = np.clip((0.5 - val) * 2.0, 0.0, 1.0) * 180.0
    a = np.clip(val * 0.72 * 255.0, 0.0, 200.0)

    rgba = np.stack([r, g, b, a], axis=-1).astype(np.uint8)
    overlay = Image.fromarray(rgba, mode='RGBA')
    output = io.BytesIO()
    overlay.save(output, format='PNG')
    encoded = base64.b64encode(output.getvalue()).decode('ascii')
    return f'data:image/png;base64,{encoded}'


def _replay_for_conv_grads(model, model_input, layer):
    import tensorflow as tf

    with tf.GradientTape() as tape:
        activations = tf.convert_to_tensor(model_input, dtype=tf.float32)
        conv_outputs = None
        for candidate in model.layers:
            activations = candidate(activations, training=False)
            if candidate is layer:
                conv_outputs = activations
                tape.watch(conv_outputs)
        predictions = activations
        prob = tf.clip_by_value(predictions[:, 0], 1e-6, 1.0 - 1e-6)
        logit = tf.math.log(prob / (1.0 - prob))
        target = tf.where(prob >= 0.5, logit, -logit)
    gradients = tape.gradient(target, conv_outputs) if conv_outputs is not None else None
    return conv_outputs, gradients


def _compute_grad_cam_map(model, model_input, layer):
    import numpy as np
    import tensorflow as tf

    model(model_input, training=False)
    model_outputs = getattr(model, 'outputs', None)
    model_output = model_outputs[0] if model_outputs else model.output
    grad_model = tf.keras.models.Model(model.inputs, [layer.output, model_output])
    grad_input = [model_input] if isinstance(model.inputs, (list, tuple)) else model_input
    with tf.GradientTape() as tape:
        conv_outputs, predictions = grad_model(grad_input, training=False)
        prob = tf.clip_by_value(predictions[:, 0], 1e-6, 1.0 - 1e-6)
        logit = tf.math.log(prob / (1.0 - prob))
        # Explain the predicted class direction (+logit for >=0.5, -logit for <0.5)
        # while avoiding sigmoid saturation vanishing gradients.
        target = tf.where(prob >= 0.5, logit, -logit)
    gradients = tape.gradient(target, conv_outputs)

    if gradients is None and hasattr(model, 'layers'):
        conv_outputs, gradients = _replay_for_conv_grads(model, model_input, layer)

    if gradients is None or conv_outputs is None:
        return None, None, None

    pred_score = float(np.asarray(predictions).reshape(-1)[0])
    weights = tf.reduce_mean(gradients, axis=(1, 2))
    cam = tf.reduce_sum(tf.multiply(conv_outputs, weights[:, None, None, :]), axis=-1)[0]
    cam = tf.maximum(cam, 0)
    maximum = tf.reduce_max(cam)
    cam = tf.where(maximum > 0, cam / maximum, cam)
    return cam.numpy().astype(np.float32), (conv_outputs, gradients), pred_score


def _compute_grad_cam_pp_map(conv_outputs, gradients):
    """Grad-CAM++ weighting using positive higher-order gradient terms."""
    import numpy as np
    import tensorflow as tf

    grads_sq = tf.square(gradients)
    grads_cube = grads_sq * gradients
    sum_activations = tf.reduce_sum(conv_outputs, axis=(1, 2), keepdims=True)
    alpha_denom = 2.0 * grads_sq + sum_activations * grads_cube + 1e-7
    alpha = tf.where(gradients != 0.0, grads_sq / alpha_denom, 0.0)
    positive_grads = tf.maximum(gradients, 0.0)
    weights = tf.reduce_sum(alpha * positive_grads, axis=(1, 2))
    cam = tf.reduce_sum(tf.multiply(conv_outputs, weights[:, None, None, :]), axis=-1)[0]
    cam = tf.maximum(cam, 0)
    maximum = tf.reduce_max(cam)
    cam = tf.where(maximum > 0, cam / maximum, cam)
    return cam.numpy().astype(np.float32)


def _compute_occlusion_map(model, model_input, *, patch_size: int = 25, stride: int = 25):
    """Fast batched sliding-window gray occlusion sensitivity map."""
    import numpy as np

    _, h, w, c = model_input.shape
    base_score = float(np.asarray(model(model_input, training=False)).reshape(-1)[0])
    fill_val = float(np.mean(model_input))

    coords = []
    perturbed = []
    for y in range(0, h, stride):
        for x in range(0, w, stride):
            y2 = min(h, y + patch_size)
            x2 = min(w, x + patch_size)
            copy = model_input[0].copy()
            copy[y:y2, x:x2, :] = fill_val
            perturbed.append(copy)
            coords.append((y, y2, x, x2))

    if not perturbed:
        return np.zeros((h, w), dtype=np.float32)

    batch = np.stack(perturbed, axis=0)
    scores = np.asarray(model(batch, training=False)).reshape(-1)
    heatmap = np.zeros((h, w), dtype=np.float32)
    counts = np.zeros((h, w), dtype=np.float32)
    for (y, y2, x, x2), occ_score in zip(coords, scores):
        delta = (base_score - float(occ_score)) if base_score >= 0.5 else (float(occ_score) - base_score)
        heatmap[y:y2, x:x2] += max(0.0, delta)
        counts[y:y2, x:x2] += 1.0
    heatmap = np.divide(heatmap, np.maximum(counts, 1.0))
    max_val = float(heatmap.max())
    if max_val > 0:
        heatmap /= max_val
    return heatmap


def _compute_integrated_gradients_map(model, model_input, *, steps: int = 16):
    """Batched Riemann Integrated Gradients from zero baseline."""
    import numpy as np
    import tensorflow as tf

    inp = tf.convert_to_tensor(model_input[0], dtype=tf.float32)
    baseline = tf.zeros_like(inp)
    alphas = tf.linspace(0.0, 1.0, steps + 1)[:, None, None, None]
    interpolated = baseline[None, ...] + alphas * (inp - baseline)[None, ...]

    with tf.GradientTape() as tape:
        tape.watch(interpolated)
        preds = model(interpolated, training=False)[:, 0]
    grads = tape.gradient(preds, interpolated)
    if grads is None:
        return None
    avg_grads = tf.reduce_mean((grads[:-1] + grads[1:]) / 2.0, axis=0)
    ig = tf.abs((inp - baseline) * avg_grads)
    ig_2d = tf.reduce_sum(ig, axis=-1).numpy().astype(np.float32)
    max_val = float(ig_2d.max())
    if max_val > 0:
        ig_2d /= max_val
    return ig_2d


def _attribution_sanity_metrics(cam_primary, cam_secondary=None) -> dict[str, Any]:
    import numpy as np
    from PIL import Image

    arr = np.asarray(cam_primary, dtype=np.float32).reshape(-1)
    std = float(arr.std())
    total = float(arr.sum())
    if total > 0:
        k = max(1, int(len(arr) * 0.1))
        top10_mass = float(np.sort(arr)[-k:].sum() / total)
    else:
        top10_mass = 0.0

    agreement = None
    if cam_secondary is not None:
        a_img = Image.fromarray((np.clip(cam_primary, 0, 1) * 255).astype(np.uint8)).resize((16, 16))
        b_img = Image.fromarray((np.clip(cam_secondary, 0, 1) * 255).astype(np.uint8)).resize((16, 16))
        a_vec = np.asarray(a_img, dtype=np.float32).reshape(-1)
        b_vec = np.asarray(b_img, dtype=np.float32).reshape(-1)
        denom = float(np.linalg.norm(a_vec) * np.linalg.norm(b_vec))
        if denom > 1e-8:
            agreement = round(float(np.dot(a_vec, b_vec) / denom), 4)

    passed = std > 1e-4 and total > 0.0
    return {
        'passed': passed,
        'nonTrivialSignal': passed,
        'top10Concentration': round(top10_mass, 4),
        'methodAgreementCosine': agreement,
    }


def generate_grad_cam(image_file, model, *, model_version: str = 'unspecified') -> dict[str, Any]:
    """Return model-derived Grad-CAM + optional multi-method explainability artifacts."""
    start = time.perf_counter()
    try:
        import numpy as np
        import tensorflow as tf  # noqa: F401
        from PIL import Image
    except Exception:
        logger.exception('ML runtime unavailable; localization is unavailable')
        return {
            'status': 'unavailable',
            'source': 'unknown',
            'reason': 'The TensorFlow runtime is unavailable on this server.',
        }

    layer = _last_convolutional_layer(model)
    if layer is None:
        return {
            'status': 'unavailable',
            'source': 'unknown',
            'reason': 'The current model does not expose a supported convolutional layer.',
        }

    try:
        image_file.seek(0)
        original = Image.open(image_file).convert('RGBA')
        orig_size = original.size
        image_file.seek(0)
        model_input = _prepare_image(image_file)

        cam_grad, tape_pair, pred_score = _compute_grad_cam_map(model, model_input, layer)
        if cam_grad is None or tape_pair is None:
            return {
                'status': 'unavailable',
                'source': 'unknown',
                'reason': 'The model did not produce gradients for localization.',
            }

        target_class = 'Pneumonia' if (pred_score or 0.0) >= 0.5 else 'No pneumonia signal'
        conv_outputs, gradients = tape_pair
        grad_cam_url = _encode_heatmap_png(cam_grad, orig_size)

        artifacts: dict[str, dict[str, Any]] = {
            'grad_cam': {
                'label': 'Grad-CAM',
                'description': f'Gradient-weighted Class Activation Map from layer {layer.name}.',
                'heatmapUrl': grad_cam_url,
            }
        }

        cam_pp = _compute_grad_cam_pp_map(conv_outputs, gradients)
        artifacts['grad_cam_pp'] = {
            'label': 'Grad-CAM++',
            'description': 'Second-order weighted class activation map emphasizing distributed regions.',
            'heatmapUrl': _encode_heatmap_png(cam_pp, orig_size),
        }

        if hasattr(model, 'layers'):
            cam_occ = _compute_occlusion_map(model, model_input)
            artifacts['occlusion'] = {
                'label': 'Occlusion sensitivity',
                'description': 'Perturbation sensitivity measuring score drop when masking 25x25 patches.',
                'heatmapUrl': _encode_heatmap_png(cam_occ, orig_size),
            }
            cam_ig = _compute_integrated_gradients_map(model, model_input)
            if cam_ig is not None:
                artifacts['integrated_gradients'] = {
                    'label': 'Integrated Gradients',
                    'description': 'Path-integrated pixel sensitivity from a zero baseline.',
                    'heatmapUrl': _encode_heatmap_png(cam_ig, orig_size),
                }
            sanity = _attribution_sanity_metrics(cam_grad, cam_occ)
        else:
            sanity = _attribution_sanity_metrics(cam_grad, cam_pp)

        latency_ms = round((time.perf_counter() - start) * 1000, 2)
        return {
            'status': 'available',
            'method': 'grad_cam',
            'source': 'model',
            'targetClass': target_class,
            'modelLayer': layer.name,
            'modelVersion': model_version,
            'heatmapUrl': grad_cam_url,
            'artifacts': artifacts,
            'sanityCheck': sanity,
            'limitations': list(EXPLANATION_LIMITATIONS),
            'latencyMs': latency_ms,
        }
    except Exception:
        logger.exception('Grad-CAM localization unavailable')
        return {
            'status': 'unavailable',
            'source': 'unknown',
            'reason': 'Grad-CAM failed for this model or input.',
        }
