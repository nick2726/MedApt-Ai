import unittest

from imaging_service.vital_validation import VitalValidationError, validate_vitals


class VitalValidationTests(unittest.TestCase):
    def valid(self, **overrides):
        values = {
            'birthdate': '1990-01-01',
            'systolicBP': '120',
            'diastolicBP': '80',
            'temperature': '37.0',
            'heartRate': '75',
            'hasCough': 'false',
            'hasHeadaches': 'true',
            'canSmellTaste': True,
        }
        values.update(overrides)
        return values

    def assert_invalid(self, **overrides):
        with self.assertRaises(VitalValidationError) as raised:
            validate_vitals(self.valid(**overrides))
        self.assertTrue(raised.exception.invalid_fields)

    def test_valid_numeric_strings_and_booleans(self):
        age, vitals = validate_vitals(self.valid())
        self.assertGreaterEqual(age, 0)
        self.assertEqual(vitals['systolic_pressure'], 120)
        self.assertEqual(vitals['heart_rate'], 75)
        self.assertFalse(vitals['has_cough'])
        self.assertTrue(vitals['has_headache'])

    def test_malformed_numeric_is_rejected(self):
        self.assert_invalid(heartRate='12x')
        self.assert_invalid(temperature='')

    def test_non_finite_numeric_is_rejected(self):
        self.assert_invalid(heartRate='NaN')
        self.assert_invalid(heartRate='Infinity')
        self.assert_invalid(heartRate='-Infinity')

    def test_integer_fields_reject_fractional_values(self):
        self.assert_invalid(heartRate='75.5')
        self.assert_invalid(systolicBP='120.2')

    def test_ranges_and_pressure_relationship_are_rejected(self):
        self.assert_invalid(birthdate='2999-01-01')
        self.assert_invalid(heartRate='10')
        self.assert_invalid(temperature='50')
        self.assert_invalid(systolicBP='40')
        self.assert_invalid(diastolicBP='130', systolicBP='120')

    def test_invalid_birthdate_and_boolean_are_rejected(self):
        self.assert_invalid(birthdate='not-a-date')
        self.assert_invalid(hasCough='sometimes')

    def test_birthdate_is_required(self):
        values = self.valid()
        del values['birthdate']
        with self.assertRaises(VitalValidationError):
            validate_vitals(values)


if __name__ == '__main__':
    unittest.main()
