"""Inference adapter for the bundled binary pneumonia model."""

import io
import logging

from .model_loader import ModelLoader

logger = logging.getLogger(__name__)
THRESHOLD = 0.5


def _prepare_image(image_file):
    # Keep scientific/ML imports inside the inference path so Django startup,
    # authentication, and migrations do not require TensorFlow to be imported.
    import numpy as np
    from PIL import Image
    from tensorflow.keras.preprocessing import image

    image_file.seek(0)
    raw = image_file.read()
    image_file.seek(0)
    img = Image.open(io.BytesIO(raw)).convert('L').resize((150, 150))
    img_array = image.img_to_array(img)
    return np.expand_dims(img_array, axis=0) / 255.0


def predict_pneumonia(image_file) -> dict:
    """Return raw model output and provenance; never collapse it to a Boolean."""
    try:
        import numpy as np

        loader = ModelLoader.get_instance()
        model_input = _prepare_image(image_file)
        prediction = loader.get_model().predict(model_input, verbose=0)
        raw_score = float(np.asarray(prediction).reshape(-1)[0])
        raw_score = max(0.0, min(1.0, raw_score))
        has_pneumonia = raw_score >= THRESHOLD
        return {
            'label': 'Pneumonia' if has_pneumonia else 'No pneumonia signal',
            'rawScore': raw_score,
            'score': raw_score,
            'scoreType': 'uncalibrated_model_score',
            'calibrated': False,
            'threshold': THRESHOLD,
            'modelName': 'Bundled chest X-ray pneumonia classifier',
            'modelVersion': loader.get_model_version(),
            'source': 'image_model',
            'hasPneumonia': has_pneumonia,
        }
    except Exception:
        logger.exception('Error running pneumonia model inference')
        raise
