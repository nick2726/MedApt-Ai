import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import IntegrationStatusPanel from './IntegrationStatusPanel';
import { apiRequest } from '@/utils/apiClient';

vi.mock('@/utils/apiClient', () => ({
  apiRequest: vi.fn(),
}));

const mockedApiRequest = vi.mocked(apiRequest);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('IntegrationStatusPanel', () => {
  it('renders explicit disabled states from the authenticated backend status', async () => {
    mockedApiRequest.mockResolvedValue({
      data: {
        status: 'ok',
        integrations: {
          rag: {
            enabled: false,
            status: 'disabled',
            issues: [],
            providerConfigured: false,
            modelConfigured: false,
            embeddingConfigured: false,
            corpusConfigured: false,
            vectorStoreConfigured: false,
            limits: { maxRetrievedChunks: 5, minRetrievalScore: 0.65, maxGeneratedTokens: 800, requestTimeoutSeconds: 20 },
          },
          mcp: {
            enabled: false,
            status: 'disabled',
            issues: [],
            serverConfigured: false,
            credentialsConfigured: false,
            requestTimeoutSeconds: 10,
          },
          security: {
            serverSideSecrets: true,
            allowedOriginsConfigured: true,
            auditMode: 'minimal',
            auditStatus: 'configured',
          },
        },
      },
      error: null,
      statusCode: 200,
      loading: false,
    });

    render(<IntegrationStatusPanel />);

    expect(await screen.findByText('RAG clinical chatbot')).toBeInTheDocument();
    expect(screen.getAllByText('Disabled')).toHaveLength(2);
    expect(mockedApiRequest).toHaveBeenCalledWith(expect.objectContaining({
      endpoint: '/api/integrations/status',
      method: 'GET',
      requiresAuth: true,
    }));
  });

  it('does not attempt a live status request in explicit demo mode', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://demo.invalid');
    render(<IntegrationStatusPanel />);

    await waitFor(() => expect(screen.getByText(/Live RAG and MCP status is unavailable in explicit demo mode/i)).toBeInTheDocument());
    expect(mockedApiRequest).not.toHaveBeenCalled();
  });
});
