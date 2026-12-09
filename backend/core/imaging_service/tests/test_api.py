import io
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image
from rest_framework.test import APIClient

from imaging_service.models import Analysis, AnalysisEvent


@override_settings(DEBUG=True, SECURE_SSL_REDIRECT=False)
class AnalysisApiTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='clinician', password='safe-test-password')
        self.other = get_user_model().objects.create_user(username='other', password='safe-test-password')
        self.client = APIClient(enforce_csrf_checks=False)
        login = self.client.post('/auth/login/', {'username': 'clinician', 'password': 'safe-test-password'}, format='json')
        self.assertEqual(login.status_code, 200)
        self.assertIn('xray_access', self.client.cookies)
        self.assertNotIn('access_token', login.data)

    def _image(self, width=256, height=256):
        buffer = io.BytesIO()
        image = Image.new('L', (width, height))
        image.putdata([(x + y) % 256 for y in range(height) for x in range(width)])
        image.save(buffer, format='PNG')
        return SimpleUploadedFile('scan.png', buffer.getvalue(), content_type='image/png')

    def test_cookie_authentication_reaches_profile(self):
        response = self.client.get('/auth/profile/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['username'], 'clinician')

    def test_refresh_rotates_and_blacklists_previous_cookie(self):
        old_refresh = self.client.cookies['xray_refresh'].value
        response = self.client.post('/auth/refresh/', {}, format='json')
        self.assertEqual(response.status_code, 200)
        new_refresh = self.client.cookies['xray_refresh'].value
        self.assertNotEqual(old_refresh, new_refresh)
        self.client.cookies['xray_refresh'] = old_refresh
        replay = self.client.post('/auth/refresh/', {}, format='json')
        self.assertEqual(replay.status_code, 401)

    def test_logout_clears_session(self):
        response = self.client.post('/auth/logout/', {}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get('/auth/profile/').status_code, 401)
        guest_session = self.client.get('/auth/session/')
        self.assertEqual(guest_session.status_code, 200)
        self.assertFalse(guest_session.data['authenticated'])
        self.assertFalse(guest_session.data['hasRefreshSession'])
        self.assertTrue(guest_session.data['csrfToken'])

    def test_session_endpoint_reports_authenticated_user_and_csrf(self):
        response = self.client.get('/auth/session/')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data['authenticated'])
        self.assertEqual(response.data['user']['username'], 'clinician')
        self.assertTrue(response.data['csrfToken'])

    def test_invalid_access_cookie_does_not_block_session_csrf_or_login(self):
        client = APIClient(enforce_csrf_checks=False)
        client.cookies['xray_access'] = 'expired.or.invalid.jwt'
        session_resp = client.get('/auth/session/')
        self.assertEqual(session_resp.status_code, 200)
        self.assertFalse(session_resp.data['authenticated'])
        csrf_resp = client.get('/auth/csrf/')
        self.assertEqual(csrf_resp.status_code, 200)
        login_resp = client.post('/auth/login/', {'username': 'clinician', 'password': 'safe-test-password'}, format='json')
        self.assertEqual(login_resp.status_code, 200)

    def test_csrf_is_required_for_login_when_enforced(self):
        csrf_client = APIClient(enforce_csrf_checks=True)
        csrf_client.get('/auth/csrf/')
        denied = csrf_client.post('/auth/login/', {'username': 'clinician', 'password': 'safe-test-password'}, format='json')
        self.assertEqual(denied.status_code, 403)
        csrf_token = csrf_client.cookies['csrftoken'].value
        allowed = csrf_client.post(
            '/auth/login/',
            {'username': 'clinician', 'password': 'safe-test-password'},
            format='json',
            HTTP_X_CSRFTOKEN=csrf_token,
        )
        self.assertEqual(allowed.status_code, 200)

    def test_missing_image_is_rejected(self):
        response = self.client.post('/api/diagnosis/multimodal', {'birthdate': '1990-01-01'}, format='multipart')
        self.assertEqual(response.status_code, 400)

    def test_quality_failure_does_not_run_model(self):
        with patch('imaging_service.views.predict_pneumonia') as predict:
            response = self.client.post(
                '/api/diagnosis/multimodal',
                {'image': self._image(32, 32), 'birthdate': '1990-01-01'},
                format='multipart',
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['status'], 'quality_failed')
        predict.assert_not_called()
        self.assertEqual(Analysis.objects.filter(user=self.user).count(), 1)

    def test_invalid_context_is_rejected(self):
        response = self.client.post(
            '/api/diagnosis/multimodal',
            {
                'image': self._image(),
                'birthdate': '1990-01-01',
                'assistanceContext': '{"urgency":"not-a-real-value"}',
            },
            format='multipart',
        )
        self.assertEqual(response.status_code, 400)

    def test_invalid_vitals_return_stable_invalid_input_response(self):
        response = self.client.post(
            '/api/diagnosis/multimodal',
            {
                'image': self._image(),
                'birthdate': '1990-01-01',
                'heartRate': 'NaN',
            },
            format='multipart',
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data['status'], 'invalid_input')
        self.assertEqual(response.data['invalidFields'][0]['field'], 'heartRate')

    @patch('imaging_service.views.predict_pneumonia', return_value={})
    def test_invalid_model_output_is_persisted_as_indeterminate(self, predict):
        response = self.client.post(
            '/api/diagnosis/multimodal',
            {
                'image': self._image(),
                'birthdate': '1990-01-01',
                'temperature': '37',
            },
            format='multipart',
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['status'], 'indeterminate')
        self.assertEqual(Analysis.objects.get(id=response.data['analysisId']).status, 'indeterminate')
        predict.assert_called_once()

    def test_analysis_detail_is_owner_scoped(self):
        analysis = Analysis.objects.create(
            user=self.user,
            image_sha256='a' * 64,
            image_metadata={},
            assistance_context={},
            quality_result={},
            model_output={},
            status='complete',
        )
        self.client.force_authenticate(user=self.other)
        response = self.client.get(f'/api/analyses/{analysis.id}')
        self.assertEqual(response.status_code, 404)

    def test_quality_override_requires_review_and_is_audited(self):
        analysis = Analysis.objects.create(
            user=self.user,
            image_sha256='b' * 64,
            image_metadata={},
            assistance_context={},
            quality_result={'status': 'needs_review'},
            model_output={},
            status='needs_review',
        )
        self.client.force_authenticate(user=self.user)
        response = self.client.post(f'/api/analyses/{analysis.id}/actions', {'action': 'quality_override'}, format='json')
        self.assertEqual(response.status_code, 400)
        response = self.client.post(
            f'/api/analyses/{analysis.id}/actions',
            {'action': 'quality_override', 'reason': 'Reviewed technical warning'},
            format='json',
        )
        self.assertEqual(response.status_code, 200)
        analysis.refresh_from_db()
        self.assertEqual(analysis.status, 'complete')
        event = AnalysisEvent.objects.get(analysis=analysis, event_type='quality_override')
        self.assertIsNotNone(event.hash_timestamp)
        self.assertTrue(AnalysisEvent.verify_chain(analysis.id)['valid'])
        AnalysisEvent.objects.filter(id=event.id).update(event_hash='0' * 64)
        self.assertFalse(AnalysisEvent.verify_chain(analysis.id)['valid'])

    def test_audit_payload_omits_secret_like_values(self):
        analysis = Analysis.objects.create(
            user=self.user,
            image_sha256='d' * 64,
            image_metadata={},
            assistance_context={},
            quality_result={'status': 'passed'},
            model_output={},
            status='complete',
        )
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            f'/api/analyses/{analysis.id}/actions',
            {'action': 'question', 'reason': 'password=do-not-store'},
            format='json',
        )
        self.assertEqual(response.status_code, 200)
        event = AnalysisEvent.objects.get(analysis=analysis, event_type='question')
        self.assertNotIn('do-not-store', event.payload['reason'])
        self.assertEqual(event.payload['reason'], '[sensitive content omitted]')

    def test_finalization_is_immutable(self):
        analysis = Analysis.objects.create(
            user=self.user,
            image_sha256='c' * 64,
            image_metadata={},
            assistance_context={},
            quality_result={'status': 'passed'},
            model_output={},
            status='complete',
        )
        self.client.force_authenticate(user=self.user)
        response = self.client.post(
            f'/api/analyses/{analysis.id}/actions',
            {'action': 'finalize', 'final_decision': {'decision': 'Reviewed'}},
            format='json',
        )
        self.assertEqual(response.status_code, 200)
        analysis.refresh_from_db()
        self.assertEqual(analysis.status, 'finalized')
        response = self.client.post(
            f'/api/analyses/{analysis.id}/actions',
            {'action': 'accept'},
            format='json',
        )
        self.assertEqual(response.status_code, 409)
