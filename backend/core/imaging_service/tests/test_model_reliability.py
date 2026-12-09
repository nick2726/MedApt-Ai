import io
import unittest
from unittest.mock import patch

import numpy as np
from PIL import Image

from imaging_service.model.experiments import build_candidate_model, plan_experiment
from imaging_service.model.model_loader import ModelLoader
from imaging_service.model.model_registry import (
    BUNDLED_MODEL_SHA256,
    ModelIntegrityError,
    get_active_model_spec,
    verify_model_checksum,
)
from imaging_service.model.preprocessing import preprocess_image_bytes


class ModelReliabilityTests(unittest.TestCase):
    def _png_bytes(self, width=256, height=256, mode='RGB'):
        buf = io.BytesIO()
        img = Image.new(mode, (width, height), color=128 if mode == 'L' else (128, 128, 128))
        img.save(buf, format='PNG')
        return buf.getvalue()

    def test_bundled_model_checksum_matches_expected_sha256(self):
        loader = ModelLoader.get_instance()
        info = verify_model_checksum(loader.get_model_path())
        self.assertTrue(info['verified'])
        self.assertEqual(info['sha256'], BUNDLED_MODEL_SHA256)

    def test_checksum_mismatch_raises_integrity_error(self):
        loader = ModelLoader.get_instance()
        with self.assertRaises(ModelIntegrityError):
            verify_model_checksum(loader.get_model_path(), expected_sha256='0' * 64)

    def test_missing_artifact_raises_integrity_error(self):
        with self.assertRaises(ModelIntegrityError):
            verify_model_checksum('/nonexistent/pneumonia_model.keras')

    def test_preprocessing_is_deterministic_and_finite(self):
        raw = self._png_bytes(320, 240, mode='RGB')
        a = preprocess_image_bytes(raw)
        b = preprocess_image_bytes(raw)
        self.assertEqual(a.tensor.shape, (1, 150, 150, 1))
        self.assertEqual(a.tensor.dtype, np.float32)
        self.assertTrue(np.array_equal(a.tensor, b.tensor))
        self.assertEqual(a.stats, b.stats)
        self.assertEqual(a.preprocessing_version, get_active_model_spec().preprocessing_version)

    def test_aspect_preserving_preprocessing_224_rgb(self):
        raw = self._png_bytes(400, 200, mode='L')
        out = preprocess_image_bytes(raw, target_size=(224, 224), channels=3, preserve_aspect=True)
        self.assertEqual(out.tensor.shape, (1, 224, 224, 3))
        self.assertTrue(out.aspect_preserved)

    def test_candidate_architecture_builders_and_experiment_plan(self):
        model_custom = build_candidate_model('custom_cnn_150')
        self.assertEqual(model_custom.input_shape, (None, 150, 150, 1))
        self.assertEqual(model_custom.output_shape, (None, 1))

        model_dense = build_candidate_model('densenet121_224', weights=None)
        self.assertEqual(model_dense.input_shape, (None, 224, 224, 3))
        self.assertEqual(model_dense.output_shape, (None, 1))

        unavailable = plan_experiment(None)
        self.assertEqual(unavailable['status'], 'dataset_unavailable')

    def test_model_loader_metadata_and_singleton_warm_load(self):
        loader = ModelLoader.get_instance()
        m1 = loader.get_model()
        m2 = loader.get_model()
        self.assertIs(m1, m2)
        meta = loader.get_metadata()
        self.assertTrue(meta['isLoaded'])
        self.assertTrue(meta['checksum']['verified'])
        self.assertGreater(meta['loadLatencyMs'], 0)
