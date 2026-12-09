import base64
import io
import os
from types import SimpleNamespace
from unittest import TestCase

import numpy as np
from PIL import Image

from imaging_service.model.localization import generate_grad_cam
from imaging_service.model.model_loader import ModelLoader


class GradCamTests(TestCase):
    @staticmethod
    def _synthetic_chest_image(width=256, height=256):
        rng = np.random.default_rng(7)
        y, x = np.mgrid[0:height, 0:width]
        cx, cy = width / 2.0, height / 2.0
        base = 175.0 - 0.35 * np.sqrt((x - cx) ** 2 + (y - cy) ** 2)
        ribs = 18.0 * np.sin(y / 14.0)
        texture = rng.normal(0.0, 6.0, size=(height, width))
        arr = np.clip(base + ribs + texture, 10, 240).astype(np.uint8)
        buffer = io.BytesIO()
        Image.fromarray(arr, mode='L').save(buffer, format='PNG')
        buffer.seek(0)
        return buffer

    def test_bundled_model_returns_multi_method_explainability_and_sanity_checks(self):
        loader = ModelLoader.get_instance()
        model = loader.get_model()
        asset_path = os.path.abspath(
            os.path.join(os.path.dirname(__file__), '..', '..', '..', '..', 'xraysetu', 'assets', 'x-ray-images', '00000001_001.png')
        )
        image_buf = open(asset_path, 'rb') if os.path.isfile(asset_path) else self._synthetic_chest_image()
        try:
            result = generate_grad_cam(image_buf, model, model_version=loader.get_model_version())
        finally:
            image_buf.close()

        self.assertEqual(result['status'], 'available')
        self.assertEqual(result['method'], 'grad_cam')
        self.assertEqual(result['source'], 'model')
        self.assertIn(result['targetClass'], ('Pneumonia', 'No pneumonia signal'))
        self.assertTrue(result['heatmapUrl'].startswith('data:image/png;base64,'))
        self.assertIn('artifacts', result)
        for key in ('grad_cam', 'grad_cam_pp', 'occlusion', 'integrated_gradients'):
            self.assertIn(key, result['artifacts'])
            self.assertTrue(result['artifacts'][key]['heatmapUrl'].startswith('data:image/png;base64,'))

        self.assertIn('sanityCheck', result)
        self.assertIsInstance(result['sanityCheck']['passed'], bool)
        if os.path.isfile(asset_path):
            self.assertTrue(result['sanityCheck']['passed'])
            self.assertIsNotNone(result['sanityCheck']['methodAgreementCosine'])
        self.assertTrue(result['limitations'])

        encoded = result['heatmapUrl'].split(',', 1)[1]
        overlay = Image.open(io.BytesIO(base64.b64decode(encoded)))
        self.assertEqual(overlay.format, 'PNG')

    def test_model_without_convolutional_layer_is_explicitly_unavailable(self):
        result = generate_grad_cam(self._synthetic_chest_image(), SimpleNamespace(layers=[]))

        self.assertEqual(result['status'], 'unavailable')
        self.assertEqual(result['source'], 'unknown')
        self.assertIn('convolutional layer', result['reason'])
