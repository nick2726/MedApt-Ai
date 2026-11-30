import base64
import io
from types import SimpleNamespace
from unittest import TestCase

from PIL import Image

from imaging_service.model.localization import generate_grad_cam
from imaging_service.model.model_loader import ModelLoader


class GradCamTests(TestCase):
    @staticmethod
    def _image(width=256, height=256):
        image = Image.new('L', (width, height))
        image.putdata([(x + y) % 256 for y in range(height) for x in range(width)])
        buffer = io.BytesIO()
        image.save(buffer, format='PNG')
        buffer.seek(0)
        return buffer

    def test_bundled_model_returns_model_derived_png_overlay(self):
        model = ModelLoader.get_instance().get_model()
        result = generate_grad_cam(self._image(), model)

        self.assertEqual(result['status'], 'available')
        self.assertEqual(result['method'], 'grad_cam')
        self.assertEqual(result['source'], 'model')
        self.assertTrue(result['heatmapUrl'].startswith('data:image/png;base64,'))

        encoded = result['heatmapUrl'].split(',', 1)[1]
        overlay = Image.open(io.BytesIO(base64.b64decode(encoded)))
        self.assertEqual(overlay.format, 'PNG')
        self.assertEqual(overlay.size, (256, 256))

    def test_model_without_convolutional_layer_is_explicitly_unavailable(self):
        result = generate_grad_cam(self._image(), SimpleNamespace(layers=[]))

        self.assertEqual(result['status'], 'unavailable')
        self.assertEqual(result['source'], 'unknown')
        self.assertIn('convolutional layer', result['reason'])
