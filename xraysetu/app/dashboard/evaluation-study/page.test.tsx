import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import EvaluationStudyPage from './page';
import { apiRequest } from '@/utils/apiClient';

vi.mock('@/components/ProtectedRoute', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/hooks/useAuth', () => ({
  default: () => ({ user: { id: 1, username: 'reviewer', role: 'reviewer' }, isLoading: false }),
  hasAdminAccess: () => true,
}));

vi.mock('@/utils/apiClient', () => ({
  apiRequest: vi.fn(),
}));

const mockedApi = vi.mocked(apiRequest);

describe('EvaluationStudyPage', () => {
  afterEach(() => vi.clearAllMocks());

  it('renders assigned blinded sessions and experiment enrollment controls cleanly', async () => {
    mockedApi.mockImplementation(async ({ endpoint }) => {
      if (endpoint === '/api/research/experiments') {
        return {
          data: {
            experiments: [
              {
                id: 'exp-1',
                title: 'Phase 5 Clinical Crossover',
                description: 'Blinded crossover study',
                protocolVersion: 'phase5-v1.0',
                datasetVersion: 'curated-v1',
                modelVersion: 'bundled-pneumonia-cnn-v1',
                contextPolicyVersion: 'policy-v3.0-deterministic',
                randomSeed: 42,
                conditionsEnabled: ['human_only', 'ai_only', 'static_ai', 'adaptive_ai'],
                counterbalanced: true,
                status: 'active',
                caseCount: 2,
                participantCount: 1,
                completedSessionsCount: 0,
                totalSessionsCount: 3,
                createdAt: '2026-12-05T10:00:00Z',
              },
            ],
          },
          error: null,
          statusCode: 200,
          loading: false,
        };
      }
      if (endpoint === '/api/research/sessions') {
        return {
          data: {
            sessions: [
              {
                id: 'sess-1',
                experimentId: 'exp-1',
                experimentTitle: 'Phase 5 Clinical Crossover',
                caseIdentifier: 'CXR-BLIND-01',
                condition: 'human_only',
                sequenceIndex: 0,
                status: 'assigned',
              },
            ],
          },
          error: null,
          statusCode: 200,
          loading: false,
        };
      }
      return { data: { analyses: [] }, error: null, statusCode: 200, loading: false };
    });

    render(<EvaluationStudyPage />);

    expect(await screen.findByText('Controlled Human-AI Evaluation Study')).toBeInTheDocument();
    expect(screen.getByText('CXR-BLIND-01')).toBeInTheDocument();
    expect(screen.getByText('Condition A: Human Only')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Assign Counterbalanced Sessions/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Run Condition B \(AI Only\)/i })).toBeInTheDocument();
  });
});
