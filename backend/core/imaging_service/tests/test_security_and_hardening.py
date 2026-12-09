import io
import logging
from types import SimpleNamespace
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ImproperlyConfigured
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import SimpleTestCase, TestCase, override_settings
from PIL import Image
from rest_framework.test import APIClient

from core.env_validation import (
    parse_database_url,
    parse_positive_int,
    validate_allowed_hosts,
    validate_cookie_samesite,
    validate_secret_key,
)
from core.logging_utils import SensitiveDataFilter
from imaging_service.knowledge_base import calculate
from imaging_service.models import Analysis, AnalysisEvent, EvaluationCase
from imaging_service.vital_validation import VitalValidationError, validate_vitals


class EnvValidationTests(SimpleTestCase):
    def test_production_secret_key_rejects_placeholders_and_short_keys(self):
        with self.assertRaises(ImproperlyConfigured):
            validate_secret_key('development-only-change-me', debug=False)
        with self.assertRaises(ImproperlyConfigured):
            validate_secret_key('short-key', debug=False)
        self.assertEqual(
            validate_secret_key('a' * 40, debug=False),
            'a' * 40,
        )

    def test_database_url_preserves_custom_port(self):
        config = parse_database_url('postgresql://medadapt:secret@db.internal:5439/medadapt_db')
        self.assertEqual(config['PORT'], 5439)
        self.assertEqual(config['HOST'], 'db.internal')
        self.assertEqual(config['NAME'], 'medadapt_db')

    def test_allowed_hosts_rejects_wildcard_in_production(self):
        with self.assertRaises(ImproperlyConfigured):
            validate_allowed_hosts('*', debug=False)
        self.assertEqual(validate_allowed_hosts('api.medadapt.example', debug=False), ['api.medadapt.example'])

    def test_samesite_and_positive_int_validation(self):
        with self.assertRaises(ImproperlyConfigured):
            validate_cookie_samesite('Invalid')
        with patch.dict('os.environ', {'TEST_INT': 'not-an-int'}):
            with self.assertRaises(ImproperlyConfigured):
                parse_positive_int('TEST_INT', 10)


class LogRedactionTests(SimpleTestCase):
    def test_sensitive_data_filter_redacts_tokens_and_passwords(self):
        flt = SensitiveDataFilter()
        record = logging.LogRecord(
            name='test',
            level=logging.INFO,
            pathname=__file__,
            lineno=1,
            msg='Authorization Bearer secret-jwt-token password=my-secret-pass',
            args=(),
            exc_info=None,
        )
        self.assertTrue(flt.filter(record))
        self.assertNotIn('secret-jwt-token', record.msg)
        self.assertNotIn('my-secret-pass', record.msg)
        self.assertIn('[REDACTED]', record.msg)


class HealthAndReadinessTests(TestCase):
    def test_health_and_ready_endpoints(self):
        client = APIClient()
        health = client.get('/health/')
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json()['status'], 'ok')
        self.assertIn('X-Request-ID', health)

        ready = client.get('/ready/')
        self.assertEqual(ready.status_code, 200)
        self.assertEqual(ready.json()['status'], 'ready')
        self.assertEqual(ready.json()['checks']['database'], 'ok')
        self.assertEqual(ready.json()['checks']['modelArtifact'], 'ok')

    def test_ready_returns_503_when_model_artifact_missing(self):
        client = APIClient()
        with patch('imaging_service.model.model_loader.ModelLoader.get_model_path', return_value='/nonexistent/model.keras'):
            ready = client.get('/ready/')
        self.assertEqual(ready.status_code, 503)
        self.assertEqual(ready.json()['status'], 'not_ready')
        self.assertEqual(ready.json()['checks']['modelArtifact'], 'missing')

    def test_unsafe_request_id_header_is_replaced(self):
        client = APIClient()
        response = client.get('/health/', HTTP_X_REQUEST_ID='bad\r\nid with spaces!!')
        self.assertEqual(response.status_code, 200)
        self.assertNotIn('bad', response['X-Request-ID'])


@override_settings(DEBUG=True, SECURE_SSL_REDIRECT=False)
class SecurityAndHardeningApiTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.clinician = User.objects.create_user(
            username='clinician1',
            email='clinician1@example.test',
            password='SafeTestPassword123!',
            role='clinician',
        )
        self.reviewer = User.objects.create_user(
            username='reviewer1',
            email='reviewer1@example.test',
            password='SafeTestPassword123!',
            role='reviewer',
        )
        self.other = User.objects.create_user(
            username='other1',
            email='other1@example.test',
            password='SafeTestPassword123!',
            role='clinician',
        )
        self.client = APIClient(enforce_csrf_checks=False)

    def _png(self, name='patient_john_doe_cxr.png', width=256, height=256):
        buf = io.BytesIO()
        img = Image.new('L', (width, height))
        img.putdata([(x * 2 + y) % 256 for y in range(height) for x in range(width)])
        img.save(buf, format='PNG')
        return SimpleUploadedFile(name, buf.getvalue(), content_type='image/png')

    def _bmp_disguised_as_png(self):
        buf = io.BytesIO()
        img = Image.new('L', (256, 256))
        img.putdata([(x + y) % 256 for y in range(256) for x in range(256)])
        img.save(buf, format='BMP')
        return SimpleUploadedFile('spoofed.png', buf.getvalue(), content_type='image/png')

    def test_signup_requires_unique_email_case_insensitive(self):
        resp = self.client.post(
            '/auth/signup/',
            {
                'username': 'newuser1',
                'email': 'CLINICIAN1@example.test',
                'password': 'SafeTestPassword123!',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn('email', resp.data)

    def test_inactive_user_cannot_refresh_or_authenticate(self):
        login = self.client.post(
            '/auth/login/',
            {'username': 'clinician1', 'password': 'SafeTestPassword123!'},
            format='json',
        )
        self.assertEqual(login.status_code, 200)
        self.clinician.is_active = False
        self.clinician.save(update_fields=['is_active'])

        profile = self.client.get('/auth/profile/')
        self.assertEqual(profile.status_code, 401)

        refresh = self.client.post('/auth/refresh/', {}, format='json')
        self.assertEqual(refresh.status_code, 401)

    def test_bmp_disguised_as_png_is_rejected_by_magic_bytes(self):
        self.client.force_authenticate(user=self.clinician)
        with patch('imaging_service.views.predict_pneumonia') as predict:
            resp = self.client.post(
                '/api/diagnosis/multimodal',
                {'image': self._bmp_disguised_as_png(), 'birthdate': '1990-01-01'},
                format='multipart',
            )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data['status'], 'quality_failed')
        predict.assert_not_called()

    def test_filename_is_stripped_from_persisted_image_metadata(self):
        self.client.force_authenticate(user=self.clinician)
        with patch(
            'imaging_service.views.predict_pneumonia',
            return_value={
                'label': 'No pneumonia signal',
                'rawScore': 0.12,
                'score': 0.12,
                'scoreType': 'uncalibrated_model_score',
                'calibrated': False,
                'threshold': 0.5,
                'modelName': 'Bundled chest X-ray pneumonia classifier',
                'modelVersion': 'sha256:test',
                'source': 'image_model',
                'hasPneumonia': False,
            },
        ), patch(
            'imaging_service.views.generate_grad_cam',
            return_value={'status': 'unavailable', 'source': 'unknown', 'reason': 'test'},
        ), patch('imaging_service.views.ModelLoader.get_instance', return_value=SimpleNamespace(get_model=lambda: None)):
            resp = self.client.post(
                '/api/upload-scan',
                {'image': self._png(name='John_Doe_MRN998877.png'), 'birthdate': '1990-01-01'},
                format='multipart',
            )
        self.assertEqual(resp.status_code, 200)
        analysis = Analysis.objects.get(id=resp.data['analysisId'])
        self.assertNotIn('name', analysis.image_metadata)
        self.assertNotIn('John_Doe', repr(analysis.image_metadata))
        self.assertEqual(analysis.image_metadata['format'], 'PNG')

    def test_audio_upload_validates_content_and_language(self):
        self.client.force_authenticate(user=self.clinician)
        bad_audio = SimpleUploadedFile('evil.webm', b'NOT_AUDIO_PAYLOAD_1234', content_type='audio/webm')
        resp = self.client.post('/api/symptoms/transcribe', {'audio': bad_audio}, format='multipart')
        self.assertEqual(resp.status_code, 400)

        valid_wav = SimpleUploadedFile('note.wav', b'RIFF\x24\x00\x00\x00WAVEfmt ', content_type='audio/wav')
        bad_lang = self.client.post(
            '/api/symptoms/transcribe',
            {'audio': valid_wav, 'language': 'en&admin=true'},
            format='multipart',
        )
        self.assertEqual(bad_lang.status_code, 400)

    def test_reviewer_role_can_access_queue_and_audit_verify(self):
        analysis = Analysis.objects.create(
            user=self.clinician,
            image_sha256='e' * 64,
            image_metadata={},
            assistance_context={},
            quality_result={'status': 'passed'},
            model_output={},
            status='complete',
        )
        AnalysisEvent.objects.create(analysis=analysis, user=self.clinician, event_type='analysis_created', payload={})
        AnalysisEvent.objects.create(analysis=analysis, user=self.clinician, event_type='accept', payload={})

        # Unrelated clinician cannot inspect or verify audit chain
        self.client.force_authenticate(user=self.other)
        self.assertEqual(self.client.get(f'/api/analyses/{analysis.id}/audit-verify').status_code, 404)

        # Reviewer role can access queue and verify audit chain
        self.client.force_authenticate(user=self.reviewer)
        queue = self.client.get('/api/review-queue')
        self.assertEqual(queue.status_code, 200)
        self.assertEqual(queue.data['count'], 1)

        verify = self.client.get(f'/api/analyses/{analysis.id}/audit-verify')
        self.assertEqual(verify.status_code, 200)
        self.assertTrue(verify.data['integrity']['valid'])
        self.assertEqual(verify.data['integrity']['eventCount'], 2)

        # Management command verifies cleanly
        call_command('verify_audit_chains', analysis_id=str(analysis.id))

    def test_gender_validation_and_knowledge_base_safety(self):
        with self.assertRaises(VitalValidationError):
            validate_vitals({'birthdate': '1990-01-01', 'gender': 'invalid_option'})
        result = calculate(120, 80, 37.0, 75, False, False, True, 35.0, None, False)
        self.assertIn('Pneumonia', result)
        self.assertIn('Covid-19', result)

    def test_evaluation_decisions_prevent_duplicate_arm_per_reviewer(self):
        self.client.force_authenticate(user=self.clinician)
        case_resp = self.client.post(
            '/api/evaluation/cases',
            {'case_identifier': 'CASE-001', 'protocol_version': 'v1'},
            format='json',
        )
        self.assertEqual(case_resp.status_code, 201)
        case_id = case_resp.data['id']
        first = self.client.post(
            f'/api/evaluation/cases/{case_id}/decisions',
            {'arm': 'clinician_ai', 'decision': {'label': 'normal'}, 'certainty': 0.8},
            format='json',
        )
        self.assertEqual(first.status_code, 201)
        duplicate = self.client.post(
            f'/api/evaluation/cases/{case_id}/decisions',
            {'arm': 'clinician_ai', 'decision': {'label': 'normal'}, 'certainty': 0.8},
            format='json',
        )
        self.assertEqual(duplicate.status_code, 409)
        self.assertEqual(EvaluationCase.objects.count(), 1)
