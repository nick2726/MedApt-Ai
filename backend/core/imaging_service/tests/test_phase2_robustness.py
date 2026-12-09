"""Phase 2 robustness, failure-recovery, and scientific evaluation regression tests."""

import io
from unittest.mock import patch

import numpy as np
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image, ImageFilter
from rest_framework.test import APIClient

from evaluation_suite import evaluate_scientific_suite
from imaging_service.model.model_registry import ModelIntegrityError
from imaging_service.models import Analysis, AnalysisEvent


def _png_bytes_from_array(arr: np.ndarray, *, mode: str = 'L', name: str = 'scan.png') -> SimpleUploadedFile:
    buf = io.BytesIO()
    img = Image.fromarray(arr.astype(np.uint8), mode=mode)
    img.save(buf, format='PNG')
    return SimpleUploadedFile(name, buf.getvalue(), content_type='image/png')


def _gradient_xray(width: int = 256, height: int = 256, seed: int = 13) -> SimpleUploadedFile:
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:height, 0:width]
    base = 95.0 + 45.0 * np.sin(xx / 28.0) * np.cos(yy / 36.0) + rng.normal(0.0, 9.0, (height, width))
    # Textured subtle lung/rib structure so sharpness & exposure pass quality guardian
    arr = np.clip(base, 12, 235)
    return _png_bytes_from_array(arr, mode='L', name='chest_sample.png')


@override_settings(DEBUG=True, SECURE_SSL_REDIRECT=False)
class Phase2RobustnessAndEvaluationTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='phase2_clinician', password='safe-test-password')
        self.client = APIClient(enforce_csrf_checks=False)
        login = self.client.post(
            '/auth/login/',
            {'username': 'phase2_clinician', 'password': 'safe-test-password'},
            format='json',
        )
        self.assertEqual(login.status_code, 200)

    def test_corrupted_non_medical_and_poor_quality_uploads_are_blocked_or_flagged(self):
        corrupted = SimpleUploadedFile('corrupt.png', b'\x89PNG\r\n\x1a\nnot-a-valid-png', content_type='image/png')
        low_res = _png_bytes_from_array(np.full((64, 64), 120, dtype=np.uint8), name='tiny.png')

        # Saturated color non-medical RGB photo (green/red landscape-like blocks)
        rgb = np.zeros((256, 256, 3), dtype=np.uint8)
        rgb[:128, :, 2] = 220
        rgb[128:, :, 1] = 200
        rgb[:, :, 0] = 40
        non_medical = _png_bytes_from_array(rgb, mode='RGB', name='landscape.png')

        # Overexposed near-white image
        overexposed = _png_bytes_from_array(np.full((256, 256), 252, dtype=np.uint8), name='overexposed.png')

        # Heavily blurred image
        rng = np.random.default_rng(7)
        blur_base = Image.fromarray(np.clip(110 + rng.normal(0, 12, (256, 256)), 0, 255).astype(np.uint8), mode='L')
        blur_img = blur_base.filter(ImageFilter.GaussianBlur(radius=9))
        blur_buf = io.BytesIO()
        blur_img.save(blur_buf, format='PNG')
        blurry = SimpleUploadedFile('blurry.png', blur_buf.getvalue(), content_type='image/png')

        # Synthetic bimodal screenshot/document image
        bimodal = np.full((256, 256), 250, dtype=np.uint8)
        bimodal[20:230, 30:100] = 5
        screenshot = _png_bytes_from_array(bimodal, name='screenshot.png')

        for bad_file, expected_statuses in [
            (corrupted, {'quality_failed'}),
            (low_res, {'quality_failed'}),
            (non_medical, {'quality_failed'}),
            (overexposed, {'quality_failed'}),
            (blurry, {'quality_failed', 'needs_review'}),
            (screenshot, {'quality_failed', 'needs_review'}),
        ]:
            with patch('imaging_service.views.predict_pneumonia') as mocked_predict:
                resp = self.client.post(
                    '/api/diagnosis/multimodal',
                    {'image': bad_file, 'birthdate': '1988-04-12'},
                    format='multipart',
                )
            self.assertEqual(resp.status_code, 200, bad_file.name)
            self.assertIn(resp.data['status'], expected_statuses, bad_file.name)
            if resp.data['status'] == 'quality_failed':
                mocked_predict.assert_not_called()
                self.assertEqual(resp.data['predictions'], [])
                self.assertTrue(resp.data['abstention']['abstained'])

    def test_uncertain_score_triggers_indeterminate_abstention_and_unavailable_calibration(self):
        with patch('imaging_service.views.predict_pneumonia') as mocked_predict, patch(
            'imaging_service.pipeline.estimate_uncertainty'
        ) as mocked_mc, patch('imaging_service.views.generate_grad_cam') as mocked_cam:
            mocked_predict.return_value = {
                'rawScore': 0.505,
                'pneumoniaProbability': 0.505,
                'hasPneumonia': True,
                'label': 'Pneumonia',
                'confidence': 0.505,
                'score': 0.505,
                'scoreType': 'uncalibrated_model_score',
                'calibrated': False,
                'modelName': 'Pneumonia CNN',
                'modelVersion': 'sha256:test',
            }
            mocked_mc.return_value = {
                'method': 'mc_dropout_and_predictive_entropy',
                'predictiveEntropy': 0.9999,
                'expectedEntropy': 0.9549,
                'uncertaintyLevel': 'high',
                'meanScore': 0.505,
                'epistemicStd': 0.085,
                'mutualInformation': 0.045,
                'decisionBoundaryMargin': 0.005,
                'mcSamples': 12,
                'mcDropoutSupported': True,
            }
            mocked_cam.return_value = None

            resp = self.client.post(
                '/api/diagnosis/multimodal',
                {'image': _gradient_xray(), 'birthdate': '1985-06-01'},
                format='multipart',
            )

        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data['status'], 'indeterminate')
        self.assertEqual(resp.data['predictions'], [])
        self.assertEqual(resp.data['calibration']['status'], 'unavailable')
        self.assertEqual(resp.data['calibration']['calibratedProbability'], None)
        self.assertTrue(resp.data['abstention']['abstained'])
        self.assertEqual(resp.data['abstention']['policyState'], 'uncertain_finding')
        self.assertEqual(resp.data['uncertainty']['uncertaintyLevel'], 'high')
        self.assertEqual(resp.data['localization']['status'], 'unavailable')

    def test_grad_cam_exception_degrades_gracefully_without_blocking_result(self):
        with patch('imaging_service.views.predict_pneumonia') as mocked_predict, patch(
            'imaging_service.pipeline.estimate_uncertainty'
        ) as mocked_mc, patch('imaging_service.views.generate_grad_cam', side_effect=RuntimeError('layer missing')):
            mocked_predict.return_value = {
                'rawScore': 0.91,
                'pneumoniaProbability': 0.91,
                'hasPneumonia': True,
                'label': 'Pneumonia',
                'confidence': 0.91,
                'score': 0.91,
                'scoreType': 'uncalibrated_model_score',
                'calibrated': False,
                'modelName': 'Pneumonia CNN',
                'modelVersion': 'sha256:test',
            }
            mocked_mc.return_value = {
                'method': 'mc_dropout_and_predictive_entropy',
                'predictiveEntropy': 0.43,
                'expectedEntropy': 0.426,
                'uncertaintyLevel': 'low',
                'meanScore': 0.90,
                'epistemicStd': 0.02,
                'mutualInformation': 0.004,
                'decisionBoundaryMargin': 0.40,
                'mcSamples': 12,
                'mcDropoutSupported': True,
            }

            resp = self.client.post(
                '/api/diagnosis/multimodal',
                {'image': _gradient_xray(), 'birthdate': '1979-02-15'},
                format='multipart',
            )

        self.assertEqual(resp.status_code, 200)
        self.assertIn(resp.data['status'], {'complete', 'needs_review'})
        self.assertEqual(resp.data['localization']['status'], 'unavailable')
        self.assertEqual(len(resp.data['predictions']), 1)

    def test_model_integrity_failure_returns_503_unavailable_and_audits_error(self):
        with patch(
            'imaging_service.pipeline.UnifiedInferencePipeline.run',
            side_effect=ModelIntegrityError('Checksum mismatch during artifact verification'),
        ):
            resp = self.client.post(
                '/api/diagnosis/multimodal',
                {'image': _gradient_xray(), 'birthdate': '1980-01-01'},
                format='multipart',
            )

        self.assertEqual(resp.status_code, 503)
        self.assertEqual(resp.data['status'], 'unavailable')
        self.assertIn('analysisId', resp.data)
        analysis = Analysis.objects.get(id=resp.data['analysisId'])
        self.assertEqual(analysis.status, 'unavailable')
        self.assertTrue(AnalysisEvent.objects.filter(analysis=analysis, event_type='analysis_error').exists())

    def test_scientific_evaluation_suite_and_endpoints(self):
        rows = [
            {'patient_id': 'P01', 'label': 1, 'score': 0.92, 'age_group': 'senior'},
            {'patient_id': 'P01', 'label': 1, 'score': 0.85, 'age_group': 'senior'},
            {'patient_id': 'P02', 'label': 1, 'score': 0.78, 'age_group': 'adult'},
            {'patient_id': 'P03', 'label': 1, 'score': 0.41, 'age_group': 'adult'},
            {'patient_id': 'P04', 'label': 0, 'score': 0.12, 'age_group': 'adult'},
            {'patient_id': 'P05', 'label': 0, 'score': 0.25, 'age_group': 'senior'},
            {'patient_id': 'P06', 'label': 0, 'score': 0.64, 'age_group': 'senior'},
            {'patient_id': 'P07', 'label': 0, 'score': 0.08, 'age_group': 'adult'},
        ]
        suite = evaluate_scientific_suite(rows, subgroup_column='age_group', seed=42)
        self.assertEqual(suite['status'], 'measured')
        self.assertFalse(suite['patientLevelLeakageDetected'])
        self.assertEqual(suite['sampleSize'], 8)
        self.assertEqual(suite['patientCount'], 7)
        self.assertIn('auroc', suite['metrics'])
        self.assertGreater(len(suite['curves']['roc']), 2)
        self.assertGreater(len(suite['curves']['riskCoverage']), 0)
        self.assertEqual(len(suite['failureCases']['falsePositives']), 1)
        self.assertEqual(len(suite['failureCases']['falseNegatives']), 1)

        with self.assertRaises(ValueError):
            evaluate_scientific_suite([{'patient_id': 'P01', 'label': 1, 'score': 0.9}])

        # Auth check on evaluation endpoints
        anon = APIClient()
        self.assertEqual(anon.get('/api/evaluation/summary').status_code, 401)
        self.assertEqual(anon.post('/api/evaluation/run', {'rows': rows}, format='json').status_code, 401)

        # Authenticated summary
        summary_resp = self.client.get('/api/evaluation/summary')
        self.assertEqual(summary_resp.status_code, 200)
        self.assertEqual(summary_resp.data['clinicalEvaluation']['status'], 'unavailable')
        self.assertIn('model', summary_resp.data)

        # Authenticated JSON evaluation run
        run_json = self.client.post('/api/evaluation/run', {'rows': rows, 'subgroupColumn': 'age_group'}, format='json')
        self.assertEqual(run_json.status_code, 200)
        self.assertEqual(run_json.data['status'], 'measured')

        # Authenticated CSV evaluation run
        csv_body = 'patient_id,label,score\nP1,1,0.9\nP2,1,0.7\nP3,0,0.2\nP4,0,0.1\n'
        csv_file = SimpleUploadedFile('eval.csv', csv_body.encode('utf-8'), content_type='text/csv')
        run_csv = self.client.post('/api/evaluation/run', {'file': csv_file}, format='multipart')
        self.assertEqual(run_csv.status_code, 200)
        self.assertEqual(run_csv.data['metrics']['accuracy'], 1.0)

        # Invalid evaluation payload rejected cleanly
        bad_run = self.client.post('/api/evaluation/run', {'rows': []}, format='json')
        self.assertEqual(bad_run.status_code, 400)
