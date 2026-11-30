import io
import unittest

import numpy as np
from PIL import Image

from imaging_service.quality_gate import MAX_UPLOAD_BYTES, evaluate_scan_quality


class QualityGateTests(unittest.TestCase):
    def _upload(self, array):
        buffer = io.BytesIO()
        Image.fromarray(array.astype(np.uint8), mode='L').save(buffer, format='PNG')
        buffer.seek(0)
        buffer.name = 'test.png'
        buffer.content_type = 'image/png'
        buffer.size = len(buffer.getvalue())
        return buffer

    def test_unreadable_image_fails(self):
        buffer = io.BytesIO(b'not-an-image')
        buffer.name = 'bad.png'
        result = evaluate_scan_quality(buffer)
        self.assertEqual(result['status'], 'failed')
        self.assertFalse(result['checks']['readable'])

    def test_small_image_fails_dimensions(self):
        result = evaluate_scan_quality(self._upload(np.zeros((32, 32))))
        self.assertEqual(result['status'], 'failed')
        self.assertEqual(result['checks']['dimensions'], 'failed')

    def test_uniform_image_fails_technical_checks(self):
        result = evaluate_scan_quality(self._upload(np.full((256, 256), 128)))
        self.assertEqual(result['status'], 'failed')
        self.assertIn('Image is nearly uniform and may be empty or unusable.', result['reasons'])

    def test_declared_oversized_upload_fails_before_decode(self):
        buffer = self._upload(np.zeros((256, 256)))
        buffer.size = MAX_UPLOAD_BYTES + 1
        result = evaluate_scan_quality(buffer)
        self.assertEqual(result['status'], 'failed')
        self.assertIn('configured size limit', result['message'])

    def test_unsupported_capabilities_are_not_evaluated(self):
        array = np.tile(np.arange(256, dtype=np.uint8), (256, 1))
        result = evaluate_scan_quality(self._upload(array))
        self.assertEqual(result['checks']['orientation'], 'not_evaluated')
        self.assertEqual(result['checks']['chestView'], 'not_evaluated')
        self.assertEqual(result['checks']['nonChestImage'], 'not_evaluated')


if __name__ == '__main__':
    unittest.main()
