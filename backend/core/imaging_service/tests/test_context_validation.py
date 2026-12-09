import json
import unittest

from imaging_service.context_validation import (
    ASSISTANCE_CONTEXT_DEFAULTS,
    parse_assistance_context,
)


class AssistanceContextValidationTests(unittest.TestCase):
    def test_missing_context_uses_safe_defaults(self):
        context, error = parse_assistance_context({})
        self.assertIsNone(error)
        self.assertEqual(context, ASSISTANCE_CONTEXT_DEFAULTS)

    def test_valid_context_is_normalized_with_defaults(self):
        context, error = parse_assistance_context({
            'assistanceContext': json.dumps({
                'clinicalSetting': 'emergency',
                'urgency': 'stat',
            }),
        })
        self.assertIsNone(error)
        self.assertEqual(context['clinicalSetting'], 'emergency')
        self.assertEqual(context['urgency'], 'stat')
        self.assertEqual(context['assistanceMode'], 'focused_review')

        legacy_ctx, legacy_err = parse_assistance_context({
            'assistanceContext': json.dumps({'assistanceMode': 'quick'}),
        })
        self.assertIsNone(legacy_err)
        self.assertEqual(legacy_ctx['assistanceMode'], 'quick')

    def test_invalid_json_is_rejected(self):
        context, error = parse_assistance_context({'assistanceContext': '{not-json'})
        self.assertIsNone(context)
        self.assertEqual(error, 'assistanceContext must be valid JSON')

    def test_invalid_enum_is_rejected(self):
        context, error = parse_assistance_context({
            'assistanceContext': json.dumps({'urgency': 'whenever'}),
        })
        self.assertIsNone(context)
        self.assertIn('Invalid assistanceContext value', error)


if __name__ == '__main__':
    unittest.main()
