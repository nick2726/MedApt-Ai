from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from imaging_service.models import Analysis, AnalysisEvent


@override_settings(DEBUG=True, SECURE_SSL_REDIRECT=False)
class ReviewWorkflowTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.owner = user_model.objects.create_user(username='owner', password='safe-test-password')
        self.assignee = user_model.objects.create_user(username='assignee', password='safe-test-password')
        self.other = user_model.objects.create_user(username='other', password='safe-test-password')
        self.staff = user_model.objects.create_user(username='staff', password='safe-test-password', is_staff=True)
        self.client = APIClient(enforce_csrf_checks=False)
        self.client.force_authenticate(user=self.owner)

    def _analysis(self, **overrides):
        values = {
            'user': self.owner,
            'image_sha256': 'a' * 64,
            'image_metadata': {},
            'assistance_context': {
                'clinicalSetting': 'emergency',
                'urgency': 'urgent',
            },
            'quality_result': {'status': 'needs_review'},
            'model_output': {},
            'status': 'needs_review',
        }
        values.update(overrides)
        return Analysis.objects.create(**values)

    def test_queue_is_scoped_and_does_not_expose_model_output(self):
        owned = self._analysis(model_output={'rawScore': 0.91, 'secret': 'do-not-return'})
        other = Analysis.objects.create(
            user=self.other,
            image_sha256='b' * 64,
            image_metadata={},
            assistance_context={},
            quality_result={'status': 'passed'},
            model_output={'rawScore': 0.12},
            status='complete',
        )

        response = self.client.get('/api/review-queue?quality_status=needs_review')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['count'], 1)
        self.assertEqual(str(response.data['results'][0]['id']), str(owned.id))
        self.assertNotIn('model_output', response.data['results'][0])
        self.assertNotIn(str(other.id), {str(item['id']) for item in response.data['results']})

    def test_assignee_can_see_case_and_owner_can_assign(self):
        analysis = self._analysis()
        response = self.client.post(
            f'/api/review-queue/{analysis.id}/workflow',
            {
                'action': 'assign',
                'assigned_to': self.assignee.id,
                'assigned_department': 'Radiology',
                'priority': 'stat',
                'assignment_status': 'assigned',
            },
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        analysis.refresh_from_db()
        self.assertEqual(analysis.assigned_to_id, self.assignee.id)
        self.assertEqual(analysis.priority, 'stat')
        self.assertEqual(analysis.assignment_status, 'assigned')
        event = AnalysisEvent.objects.get(analysis=analysis, event_type='assignment_updated')
        self.assertEqual(event.payload['updatedFields'], ['assigned_department', 'assigned_to', 'assignment_status', 'priority'])
        self.assertTrue(AnalysisEvent.verify_chain(analysis.id)['valid'])

        self.client.force_authenticate(user=self.assignee)
        queue = self.client.get('/api/review-queue?assigned_to=assignee')
        self.assertEqual(queue.status_code, 200)
        self.assertEqual(queue.data['count'], 1)

    def test_workflow_access_is_denied_to_unrelated_user(self):
        analysis = self._analysis()
        self.client.force_authenticate(user=self.other)

        response = self.client.post(
            f'/api/review-queue/{analysis.id}/workflow',
            {'action': 'review_notes', 'review_agreement': 'agree'},
            format='json',
        )

        self.assertEqual(response.status_code, 404)

    def test_review_notes_are_persisted_without_storing_free_text_in_audit_payload(self):
        analysis = self._analysis()
        response = self.client.post(
            f'/api/review-queue/{analysis.id}/workflow',
            {
                'action': 'review_notes',
                'review_rationale': 'Contains patient-identifying narrative that stays on the case record.',
                'review_agreement': 'uncertain',
                'correction_reason': 'password=do-not-audit',
                'follow_up_required': True,
            },
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        analysis.refresh_from_db()
        self.assertEqual(analysis.review_agreement, 'uncertain')
        self.assertTrue(analysis.follow_up_required)
        event = AnalysisEvent.objects.get(analysis=analysis, event_type='review_notes_updated')
        self.assertNotIn('patient-identifying', str(event.payload))
        self.assertNotIn('do-not-audit', str(event.payload))
        self.assertTrue(event.payload['hasReviewRationale'])
        self.assertTrue(event.payload['hasCorrectionReason'])

    def test_invalid_assignment_status_requires_assignee(self):
        analysis = self._analysis()

        response = self.client.post(
            f'/api/review-queue/{analysis.id}/workflow',
            {'action': 'assign', 'assignment_status': 'in_progress'},
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        analysis.refresh_from_db()
        self.assertEqual(analysis.assignment_status, 'unassigned')

    def test_queue_filters_priority_and_date(self):
        self._analysis(priority='stat', due_at=timezone.now() + timedelta(days=1))
        self._analysis(priority='routine')

        response = self.client.get('/api/review-queue?priority=stat&created_from=2020-01-01')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['count'], 1)
        self.assertEqual(response.data['results'][0]['priority'], 'stat')

    def test_assigned_clinician_can_finalize_and_assignment_completes(self):
        analysis = self._analysis(assigned_to=self.assignee, assignment_status='in_progress')
        self.client.force_authenticate(user=self.assignee)

        detail = self.client.get(f'/api/analyses/{analysis.id}')
        self.assertEqual(detail.status_code, 200)
        response = self.client.post(
            f'/api/analyses/{analysis.id}/actions',
            {'action': 'finalize', 'final_decision': {'decision': 'Clinician reviewed'}},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        analysis.refresh_from_db()
        self.assertEqual(analysis.status, 'finalized')
        self.assertEqual(analysis.assignment_status, 'completed')

    def test_staff_can_review_all_cases(self):
        self._analysis()
        Analysis.objects.create(
            user=self.other,
            image_sha256='c' * 64,
            image_metadata={},
            assistance_context={},
            quality_result={},
            model_output={},
            status='complete',
        )
        self.client.force_authenticate(user=self.staff)

        response = self.client.get('/api/review-queue')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['count'], 2)
