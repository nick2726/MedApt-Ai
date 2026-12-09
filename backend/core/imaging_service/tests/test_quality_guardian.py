import io
import os
import unittest

import numpy as np
from PIL import Image

from imaging_service.quality_guardian import MAX_UPLOAD_BYTES, ScanQualityGuardian


class ScanQualityGuardianTests(unittest.TestCase):
    def _file(self, array, *, fmt='PNG', name='scan.png', mode='L'):
        buf = io.BytesIO()
        Image.fromarray(array.astype(np.uint8), mode=mode).save(buf, format=fmt)
        buf.seek(0)
        buf.name = name
        buf.size = len(buf.getvalue())
        return buf

    def _realistic_radiograph(self, width=320, height=320):
        rng = np.random.default_rng(7)
        y, x = np.mgrid[0:height, 0:width]
        cx, cy = width / 2.0, height / 2.0
        # Smooth thoracic gradient + fine lung texture so it has >=16 gray levels and natural sharpness
        base = 175.0 - 0.35 * np.sqrt((x - cx) ** 2 + (y - cy) ** 2)
        ribs = 18.0 * np.sin(y / 14.0)
        texture = rng.normal(0.0, 6.0, size=(height, width))
        img = np.clip(base + ribs + texture, 10, 240)
        # Dark outer margins to simulate collimation
        img[:, :12] = 8
        img[:, -12:] = 8
        return img

    def test_valid_radiograph_passes_with_explicit_non_clinical_disclosure(self):
        result = ScanQualityGuardian.evaluate(self._file(self._realistic_radiograph()))
        self.assertEqual(result['status'], 'passed')
        self.assertEqual(result['decisionState'], 'technical_checks_passed')
        self.assertTrue(result['inferenceAllowed'])
        self.assertFalse(result['clinicallyValidatedQualityModel'])
        result.pop('_payload', None)

    def test_corrupted_file_and_invalid_extension_rejected_as_unsupported(self):
        bad = io.BytesIO(b'corrupted-not-png')
        bad.name = 'scan.png'
        bad.size = 17
        res1 = ScanQualityGuardian.evaluate(bad)
        self.assertEqual(res1['decisionState'], 'unsupported_input')
        self.assertFalse(res1['inferenceAllowed'])

        # Valid PNG bytes but .bmp extension
        bmp_ext = self._file(self._realistic_radiograph(), fmt='PNG', name='scan.bmp')
        res2 = ScanQualityGuardian.evaluate(bmp_ext)
        self.assertEqual(res2['decisionState'], 'unsupported_input')
        self.assertEqual(res2['checks']['extensionMatch'], 'failed')

    def test_extension_mismatch_png_bytes_with_jpg_name_flags_manual_review(self):
        mismatch = self._file(self._realistic_radiograph(), fmt='PNG', name='scan.jpg')
        res = ScanQualityGuardian.evaluate(mismatch)
        self.assertEqual(res['status'], 'needs_review')
        self.assertEqual(res['decisionState'], 'manual_review_required')
        self.assertEqual(res['checks']['extensionMatch'], 'needs_review')

    def test_color_photo_is_rejected_as_non_medical_color_image(self):
        rgb = np.zeros((256, 256, 3), dtype=np.uint8)
        rgb[:, :, 0] = 220
        rgb[:, :, 1] = 40
        rgb[:, :, 2] = 30
        res = ScanQualityGuardian.evaluate(self._file(rgb, mode='RGB', name='photo.png'))
        self.assertEqual(res['decisionState'], 'unsupported_input')
        self.assertFalse(res['inferenceAllowed'])
        self.assertEqual(res['checks']['colorDomainHeuristic'], 'failed')

    def test_bimodal_screenshot_is_rejected_as_ood(self):
        img = np.zeros((256, 256), dtype=np.uint8)
        img[20:236, 20:236] = 255
        res = ScanQualityGuardian.evaluate(self._file(img, name='screenshot.png'))
        self.assertEqual(res['decisionState'], 'unsupported_input')
        self.assertFalse(res['inferenceAllowed'])

    def test_blurry_and_exposure_extreme_images_fail_quality(self):
        # Smooth constant/ultra-blur gradient
        blur = np.tile(np.linspace(110, 140, 256), (256, 1))
        res_blur = ScanQualityGuardian.evaluate(self._file(blur, name='blur.png'))
        self.assertEqual(res_blur['decisionState'], 'insufficient_image_quality')
        self.assertFalse(res_blur['inferenceAllowed'])

        # Severely underexposed
        dark = np.random.default_rng(1).integers(0, 8, size=(256, 256))
        res_dark = ScanQualityGuardian.evaluate(self._file(dark, name='dark.png'))
        self.assertEqual(res_dark['status'], 'failed')
        self.assertFalse(res_dark['inferenceAllowed'])

    def test_truncation_warning_when_bright_anatomy_touches_all_borders(self):
        img = self._realistic_radiograph(320, 320)
        # Overwrite margins with bright tissue intensity (> 0.25 -> > 64)
        img[:, :20] = 180
        img[:, -20:] = 180
        img[:20, :] = 180
        img[-20:, :] = 180
        res = ScanQualityGuardian.evaluate(self._file(img, name='cropped.png'))
        self.assertEqual(res['checks']['truncation'], 'needs_review')
        self.assertEqual(res['decisionState'], 'manual_review_required')

    def test_oversized_upload_blocked_before_decode(self):
        f = self._file(self._realistic_radiograph())
        f.size = MAX_UPLOAD_BYTES + 1
        res = ScanQualityGuardian.evaluate(f)
        self.assertEqual(res['decisionState'], 'unsupported_input')
        self.assertFalse(res['inferenceAllowed'])

    def test_sample_chest_xray_assets_are_accepted(self):
        asset_dir = os.path.abspath(
            os.path.join(os.path.dirname(__file__), '..', '..', '..', '..', 'xraysetu', 'assets', 'x-ray-images')
        )
        if not os.path.isdir(asset_dir):
            self.skipTest('Sample asset directory not present')
        pngs = [f for f in os.listdir(asset_dir) if f.endswith('.png')]
        self.assertTrue(pngs)
        for name in pngs:
            with open(os.path.join(asset_dir, name), 'rb') as handle:
                buf = io.BytesIO(handle.read())
                buf.name = name
                buf.size = len(buf.getvalue())
                res = ScanQualityGuardian.evaluate(buf)
                self.assertTrue(res['inferenceAllowed'], f'{name} failed unexpectedly: {res["reasons"]}')
                self.assertIn(res['status'], ('passed', 'needs_review'))
