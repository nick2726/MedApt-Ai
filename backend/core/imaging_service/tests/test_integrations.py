from django.contrib.auth import get_user_model
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework.test import APIClient

from core.integration_config import IntegrationConfig


class IntegrationConfigTests(SimpleTestCase):
    def test_integrations_are_disabled_by_default(self):
        config = IntegrationConfig.from_environment({})
        status = config.public_status()
        self.assertEqual(status['rag']['status'], 'disabled')
        self.assertEqual(status['mcp']['status'], 'disabled')
        self.assertTrue(status['security']['serverSideSecrets'])

    def test_enabled_incomplete_rag_is_unavailable(self):
        config = IntegrationConfig.from_environment({'RAG_ENABLED': 'true'})
        status = config.public_status()
        self.assertEqual(status['rag']['status'], 'unavailable')
        self.assertIn('RAG_LLM_PROVIDER', status['rag']['issues'])

    def test_invalid_limits_are_misconfigured(self):
        config = IntegrationConfig.from_environment({
            'RAG_ENABLED': 'true',
            'RAG_MAX_RETRIEVED_CHUNKS': 'not-a-number',
        })
        status = config.public_status()
        self.assertEqual(status['rag']['status'], 'misconfigured')
        self.assertIn('RAG_MAX_RETRIEVED_CHUNKS', status['rag']['issues'])

    def test_status_never_contains_secret_values(self):
        config = IntegrationConfig.from_environment({
            'MCP_ENABLED': 'true',
            'MCP_SERVER_URL': 'https://mcp.internal.example',
            'MCP_SHARED_SECRET': 'do-not-return-this-secret',
        })
        status_text = repr(config.public_status())
        self.assertNotIn('do-not-return-this-secret', status_text)
        self.assertTrue(config.public_status()['mcp']['credentialsConfigured'])


@override_settings(DEBUG=True, SECURE_SSL_REDIRECT=False)
class IntegrationStatusApiTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='integration-user', password='safe-test-password')
        self.client = APIClient(enforce_csrf_checks=False)

    def test_status_requires_authentication(self):
        response = self.client.get('/api/integrations/status')
        self.assertEqual(response.status_code, 401)

    def test_authenticated_status_returns_safe_configuration(self):
        login = self.client.post('/auth/login/', {'username': 'integration-user', 'password': 'safe-test-password'}, format='json')
        self.assertEqual(login.status_code, 200)
        response = self.client.get('/api/integrations/status')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['status'], 'ok')
        self.assertEqual(response.data['integrations']['rag']['status'], 'disabled')
        self.assertEqual(response.data['integrations']['mcp']['status'], 'disabled')
        self.assertNotIn('MCP_SHARED_SECRET', repr(response.data))
