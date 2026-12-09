import io
import json
import os
import tempfile
import unittest

import numpy as np
from PIL import Image

from imaging_service.model.calibration import (
    IsotonicScaler,
    PlattScaler,
    TemperatureScaler,
    apply_runtime_calibration,
    evaluate_calibration_methods,
)
from imaging_service.model.model_loader import ModelLoader
from imaging_service.model.preprocessing import preprocess_image_bytes
from imaging_service.model.uncertainty import (
    binary_entropy_bits,
    derive_abstention_threshold,
    estimate_uncertainty,
    evaluate_abstention_policy,
)


class CalibrationAndUncertaintyTests(unittest.TestCase):
    def _sample_image_tensor(self):
        rng = np.random.default_rng(11)
        arr = np.clip(120 + rng.normal(0, 20, (256, 256)), 0, 255).astype(np.uint8)
        buf = io.BytesIO()
        Image.fromarray(arr, mode='L').save(buf, format='PNG')
        return preprocess_image_bytes(buf.getvalue()).tensor

    def test_calibration_fitters_and_selection(self):
        rng = np.random.default_rng(42)
        raw_logits = rng.normal(0.0, 2.2, size=120)
        probs_true = 1.0 / (1.0 + np.exp(-raw_logits))
        labels = [int(rng.random() < p) for p in probs_true]
        # Make raw scores overconfident by sharpening logits by 2.5x
        overconfident_scores = [float(1.0 / (1.0 + np.exp(-2.5 * z))) for z in raw_logits]

        val_y, test_y = labels[:60], labels[60:]
        val_s, test_s = overconfident_scores[:60], overconfident_scores[60:]

        temp = TemperatureScaler().fit(val_y, val_s)
        self.assertGreater(temp.temperature, 1.0)
        platt = PlattScaler().fit(val_y, val_s)
        self.assertGreater(platt.coef, 0.0)
        iso = IsotonicScaler().fit(val_y, val_s)
        self.assertEqual(len(iso.predict_proba(test_s)), len(test_s))

        report = evaluate_calibration_methods(val_y, val_s, test_y, test_s)
        self.assertIn(report['selectedMethod'], {'uncalibrated', 'temperature_scaling', 'platt_scaling', 'isotonic_regression'})
        self.assertIn('temperature_scaling', report['methods'])

    def test_runtime_calibration_reports_unavailable_without_artifact(self):
        res = apply_runtime_calibration(0.82, artifact_path='/nonexistent/calibrator.json').to_dict()
        self.assertEqual(res['status'], 'unavailable')
        self.assertIsNone(res['calibratedProbability'])

        with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False) as tmp:
            json.dump({'method': 'temperature_scaling', 'temperature': 1.8, 'artifactId': 'val-temp-v1'}, tmp)
            path = tmp.name
        try:
            cal = apply_runtime_calibration(0.82, artifact_path=path).to_dict()
            self.assertEqual(cal['status'], 'calibrated')
            self.assertEqual(cal['method'], 'temperature_scaling')
            self.assertLess(cal['calibratedProbability'], 0.82)
        finally:
            os.remove(path)

    def test_mc_dropout_on_bundled_model_executes_stochastically(self):
        model = ModelLoader.get_instance().get_model()
        tensor = self._sample_image_tensor()
        det = float(model(tensor, training=False).numpy().reshape(-1)[0])
        unc = estimate_uncertainty(model, tensor, det, n_samples=12, seed=42)
        self.assertTrue(unc['mcDropoutSupported'])
        self.assertEqual(unc['mcSamples'], 12)
        self.assertGreaterEqual(unc['predictiveEntropy'], 0.0)
        self.assertLessEqual(unc['predictiveEntropy'], 1.0)
        self.assertGreaterEqual(unc['epistemicStd'], 0.0)
        self.assertIn(unc['uncertaintyLevel'], {'low', 'moderate', 'high'})

    def test_entropy_and_abstention_policy_states(self):
        self.assertAlmostEqual(binary_entropy_bits(0.5), 1.0, places=3)
        self.assertLess(binary_entropy_bits(0.99), 0.1)

        ood = evaluate_abstention_policy(
            quality_result={'status': 'failed', 'decisionState': 'unsupported_input', 'inferenceAllowed': False, 'reasons': ['Color photo']},
            model_output=None,
            uncertainty=None,
            calibration=None,
        )
        self.assertEqual(ood['policyState'], 'out_of_distribution_input')
        self.assertTrue(ood['abstained'])

        unsuitable = evaluate_abstention_policy(
            quality_result={'status': 'failed', 'decisionState': 'insufficient_image_quality', 'inferenceAllowed': False, 'reasons': ['Blurry']},
            model_output=None,
            uncertainty=None,
            calibration=None,
        )
        self.assertEqual(unsuitable['policyState'], 'unsuitable_image')
        self.assertTrue(unsuitable['abstained'])

        unavailable = evaluate_abstention_policy(
            quality_result={'status': 'passed', 'decisionState': 'technical_checks_passed', 'inferenceAllowed': True},
            model_output=None,
            uncertainty=None,
            calibration=None,
        )
        self.assertEqual(unavailable['policyState'], 'model_unavailable')
        self.assertTrue(unavailable['abstained'])

        uncertain = evaluate_abstention_policy(
            quality_result={'status': 'passed', 'decisionState': 'technical_checks_passed', 'inferenceAllowed': True},
            model_output={'rawScore': 0.51},
            uncertainty={'uncertaintyLevel': 'high', 'decisionBoundaryMargin': 0.01, 'predictiveEntropy': 0.99, 'epistemicStd': 0.08},
            calibration={'status': 'unavailable'},
        )
        self.assertEqual(uncertain['policyState'], 'uncertain_finding')
        self.assertTrue(uncertain['abstained'])

        review = evaluate_abstention_policy(
            quality_result={'status': 'needs_review', 'decisionState': 'quality_concerns_detected', 'inferenceAllowed': True, 'reasons': ['Low contrast']},
            model_output={'rawScore': 0.91},
            uncertainty={'uncertaintyLevel': 'low', 'decisionBoundaryMargin': 0.41, 'predictiveEntropy': 0.43, 'epistemicStd': 0.02},
            calibration={'status': 'unavailable'},
        )
        self.assertEqual(review['policyState'], 'clinician_review_required')
        self.assertFalse(review['abstained'])

        avail = evaluate_abstention_policy(
            quality_result={'status': 'passed', 'decisionState': 'technical_checks_passed', 'inferenceAllowed': True},
            model_output={'rawScore': 0.95},
            uncertainty={'uncertaintyLevel': 'low', 'decisionBoundaryMargin': 0.45, 'predictiveEntropy': 0.28, 'epistemicStd': 0.01},
            calibration={'status': 'unavailable'},
        )
        self.assertEqual(avail['policyState'], 'analysis_available')
        self.assertFalse(avail['abstained'])

    def test_derive_abstention_threshold(self):
        labels = [0, 0, 1, 1, 1, 0, 1, 0]
        scores = [0.1, 0.2, 0.9, 0.85, 0.51, 0.49, 0.88, 0.15]
        res = derive_abstention_threshold(labels, scores, target_selective_accuracy=0.95)
        self.assertGreaterEqual(res['selectiveAccuracy'], 0.95)
        self.assertGreater(res['coverage'], 0.5)
