import unittest

from evaluation_metrics import (
    aggregate_override_rate,
    evaluate_quality_gate,
    expected_calibration_error,
    human_ai_agreement,
    patient_level_split,
    validate_patient_rows,
)


class EvaluationProtocolTests(unittest.TestCase):
    def test_missing_labelled_data_is_unavailable(self):
        with self.assertRaises(ValueError):
            validate_patient_rows([])

    def test_patient_split_never_separates_rows_from_one_patient(self):
        rows = [
            {'patient_id': f'p{patient}', 'label': str(patient % 2), 'score': '0.5'}
            for patient in range(20)
            for _ in range(2)
        ]
        splits = patient_level_split(rows)
        memberships = {}
        for split, split_rows in splits.items():
            for row in split_rows:
                patient = row['patient_id']
                if patient in memberships:
                    self.assertEqual(memberships[patient], split)
                memberships[patient] = split

    def test_calibration_error_reports_reliability_bins(self):
        result = expected_calibration_error([0, 1, 1, 0], [0.1, 0.9, 0.8, 0.2], bins=2)
        self.assertIn('expected_calibration_error', result)
        self.assertEqual(result['bins'], 2)

    def test_override_rate_requires_explicit_boolean(self):
        result = aggregate_override_rate([
            {'arm': 'clinician_ai', 'decision': {'overrode_ai': True}},
            {'arm': 'clinician_ai', 'decision': {'overrode_ai': False}},
        ])
        self.assertEqual(result['override_rate'], 0.5)
        with self.assertRaises(ValueError):
            aggregate_override_rate([{'arm': 'clinician_ai', 'decision': {'comment': 'changed'}}])

    def test_human_ai_agreement_uses_paired_structured_decisions(self):
        result = human_ai_agreement([
            {'arm': 'clinician_ai', 'decision': {'human_decision': 'positive', 'ai_decision': 'positive'}},
            {'arm': 'clinician_ai', 'decision': {'human_decision': 'negative', 'ai_decision': 'positive'}},
        ])
        self.assertEqual(result['agreement_rate'], 0.5)

    def test_quality_gate_requires_explicit_reference_labels(self):
        result = evaluate_quality_gate([
            {'quality_label': 'acceptable_quality', 'gate_status': 'passed'},
            {'quality_label': 'unacceptable_quality', 'gate_status': 'failed'},
        ])
        self.assertEqual(result['sensitivity'], 1.0)
        with self.assertRaises(ValueError):
            evaluate_quality_gate([{'quality_label': 'unknown', 'gate_status': 'passed'}])


if __name__ == '__main__':
    unittest.main()
