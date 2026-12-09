"""Tests for deterministic Adaptive Context-Policy Engine invariants."""

from django.test import SimpleTestCase

from imaging_service.adaptive_policy import CANONICAL_ASSISTANCE_MODES, ContextPolicyEngine


class ContextPolicyEngineTests(SimpleTestCase):
    def _base_inputs(self):
        return dict(
            clinical_task='diagnostic_review',
            clinical_setting='inpatient',
            urgency='routine',
            quality_result={'status': 'needs_review', 'reasons': ['Borderline contrast range.']},
            model_output={
                'modelId': 'bundled-pneumonia-cnn-v1',
                'modelName': 'Bundled CNN',
                'modelVersion': 'sha256:test',
                'preprocessingVersion': 'preproc-v2.0-gray150-unit',
                'rawScore': 0.84,
                'calibration': {'status': 'unavailable', 'method': 'none', 'calibratedProbability': None},
                'analysis': {'imageModel': {'predictions': [{'label': 'Pneumonia', 'confidence': 0.84}]}},
                'localization': {'status': 'available', 'modelLayer': 'conv2d_4', 'artifacts': {'grad_cam': {}}},
            },
            uncertainty={'uncertaintyLevel': 'moderate', 'predictiveEntropy': 0.63, 'decisionBoundaryMargin': 0.34},
            abstention={'abstained': False, 'policyState': 'clinician_review_required', 'humanReviewRequired': True},
            evidence={
                'status': 'available',
                'citations': [
                    {'evidenceId': 'ev-1', 'documentTitle': 'WHO Pneumonia Guidance', 'sectionReference': 'Diagnosis'},
                    {'evidenceId': 'ev-2', 'documentTitle': 'NICE NG191', 'sectionReference': 'Imaging'},
                    {'evidenceId': 'ev-3', 'documentTitle': 'PMC Study', 'sectionReference': 'Limitations'},
                ],
            },
            review_history=[{'eventType': 'analysis_created'}],
            disagreements=[{'reason': 'Rib superimposition mimics opacity'}],
        )

    def test_all_four_modes_produce_distinct_presentations_while_preserving_invariants(self):
        base = self._base_inputs()
        outputs = {
            mode: ContextPolicyEngine.evaluate(assistance_mode=mode, **base)
            for mode in CANONICAL_ASSISTANCE_MODES
        }

        densities = {outputs[m]['presentation']['informationDensity'] for m in CANONICAL_ASSISTANCE_MODES}
        self.assertEqual(len(densities), 4)

        baseline_invariants = outputs['focused_review']['invariants']
        for mode in CANONICAL_ASSISTANCE_MODES:
            self.assertEqual(outputs[mode]['invariants'], baseline_invariants)
            self.assertFalse(outputs[mode]['invariants']['clinicianCompetenceInferred'])
            self.assertTrue(outputs[mode]['invariants']['humanReviewRequired'])
            self.assertGreaterEqual(len(outputs[mode]['invariants']['criticalWarnings']), 2)

        self.assertEqual(len(outputs['focused_review']['sections']['supportingEvidence']), 2)
        self.assertIn('medicalTerminology', outputs['teaching']['sections'])
        self.assertIn('technicalModelMetadata', outputs['specialist_review']['sections'])
        self.assertIn('scoreProvenance', outputs['detailed_review']['sections'])

    def test_stat_urgency_promotes_outstanding_review_and_preserves_abstention(self):
        base = self._base_inputs()
        base['urgency'] = 'stat'
        base['abstention'] = {'abstained': True, 'policyState': 'uncertain_finding', 'humanReviewRequired': True}
        stat_focused = ContextPolicyEngine.evaluate(assistance_mode='focused_review', **base)
        self.assertEqual(stat_focused['presentation']['presentationOrder'][0], 'outstanding_review')
        self.assertTrue(stat_focused['invariants']['abstained'])
        self.assertEqual(stat_focused['sections']['conciseFindings']['headline'], 'Withheld due to abstention')
