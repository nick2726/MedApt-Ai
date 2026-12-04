"""Optional Grad-CAM localization for models that expose a convolutional layer."""

import base64
import io
import logging

from .model_predict import _prepare_image

logger = logging.getLogger(__name__)


def _last_convolutional_layer(model):
    for layer in reversed(model.layers):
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


def generate_grad_cam(image_file, model):
    """Return model-derived localization or an explicit unavailable result."""
    try:
        import numpy as np
        import tensorflow as tf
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
        image_file.seek(0)
        model_input = _prepare_image(image_file)
        # Keras 3 can expose ``inputs`` while leaving the singular ``output``
        # property undefined on a deserialized Sequential model until it has
        # been called. Warm it up and prefer the stable outputs list so the
        # Grad-CAM path works with the bundled artifact as well as functional
        # models.
        model(model_input, training=False)
        model_outputs = getattr(model, 'outputs', None)
        model_output = model_outputs[0] if model_outputs else model.output
        grad_model = tf.keras.models.Model(model.inputs, [layer.output, model_output])
        grad_input = [model_input] if isinstance(model.inputs, (list, tuple)) else model_input
        with tf.GradientTape() as tape:
            conv_outputs, predictions = grad_model(grad_input, training=False)
            target = predictions[:, 0]
        gradients = tape.gradient(target, conv_outputs)

        # A deserialized Keras Sequential model can expose a disconnected
        # symbolic graph even though eager inference works. In that case,
        # replay its layers under the tape so the activation remains connected
        # to the scalar prediction used by Grad-CAM.
        if gradients is None and hasattr(model, 'layers'):
            with tf.GradientTape() as tape:
                activations = model_input
                conv_outputs = None
                for candidate in model.layers:
                    activations = candidate(activations, training=False)
                    if candidate is layer:
                        conv_outputs = activations
                predictions = activations
                if conv_outputs is not None:
                    tape.watch(conv_outputs)
                target = predictions[:, 0]
            gradients = tape.gradient(target, conv_outputs) if conv_outputs is not None else None

        if gradients is None or conv_outputs is None:
            return {
                'status': 'unavailable',
                'source': 'unknown',
                'reason': 'The model did not produce gradients for localization.',
            }
        weights = tf.reduce_mean(gradients, axis=(1, 2))
        cam = tf.reduce_sum(tf.multiply(conv_outputs, weights[:, None, None, :]), axis=-1)[0]
        cam = tf.maximum(cam, 0)
        maximum = tf.reduce_max(cam)
        cam = tf.where(maximum > 0, cam / maximum, cam)
        cam_array = (cam.numpy() * 255).astype(np.uint8)
        heatmap = Image.fromarray(cam_array, mode='L').resize(original.size, Image.Resampling.BILINEAR)
        alpha = heatmap.point(lambda value: int(value * 0.65))
        overlay = Image.new('RGBA', original.size, (255, 0, 0, 0))
        overlay.putalpha(alpha)
        output = io.BytesIO()
        overlay.save(output, format='PNG')
        encoded = base64.b64encode(output.getvalue()).decode('ascii')
        return {
            'status': 'available',
            'method': 'grad_cam',
            'source': 'model',
            'modelLayer': layer.name,
            'heatmapUrl': f'data:image/png;base64,{encoded}',
        }
    except Exception:
        logger.exception('Grad-CAM localization unavailable')
        return {
            'status': 'unavailable',
            'source': 'unknown',
            'reason': 'Grad-CAM failed for this model or input.',
        }
