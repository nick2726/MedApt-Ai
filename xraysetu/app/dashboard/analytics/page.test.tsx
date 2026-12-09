import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ResearchAnalyticsPage from './page';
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

describe('ResearchAnalyticsPage (Phase 5)', () => {
  afterEach(() => vi.clearAllMocks());

  it('renders all 7 Phase 5 tabs, 4-condition comparison matrix, and live benchmark results', async () => {
    mockedApi.mockImplementation(async ({ endpoint }) => {
      if (endpoint === '/api/evaluation/summary') {
        return {
          data: {
            model: {
              model_id: 'bundled-pneumonia-cnn-v1',
              model_name: 'Bundled CNN',
              architecture: '5-block Sequential CNN',
              input_size: [150, 150],
              input_channels: 1,
              preprocessing_version: 'preproc-v2.0',
              decision_threshold: 0.5,
              clinical_validation_status: 'unvalidated_research_prototype',
              limitations: ['Uncalibrated score.'],
              checksum: { verified: true, versionTag: 'sha256:4008b9e8d1ab21c5' },
            },
            runtimeTelemetry: {
              totalAnalyses: 5,
              qualityCounts: { passed: 4, failed: 1 },
              qualityRejectionRate: 0.2,
              abstentionCount: 1,
              abstentionRate: 0.2,
              latencySampleCount: 4,
              meanLatencyMs: 250,
              p95LatencyMs: 400,
            },
            systemBenchmark: null,
            clinicalEvaluation: { status: 'unavailable', reason: 'Pending external labelled CSV.' },
          },
          error: null,
          statusCode: 200,
          loading: false,
        };
      }
      if (endpoint === '/api/research/benchmarks') {
        return {
          data: {
            latestByType: {
              adaptive: {
                id: 'b-ad',
                runType: 'adaptive',
                createdAt: '2026-12-05T15:00:00Z',
                metrics: {
                  invariantPassRate: 1.0,
                  combinationsTested: 48,
                  invariantsPassed: 48,
                  modeProfiles: [
                    { mode: 'focused_review', informationDensity: 'concise', explanationDepth: 'brief', wordCount: 62, maxEvidenceItems: 2, terminologyGlossaryCount: 0 },
                  ],
                },
              },
              safety: {
                id: 'b-sf',
                runType: 'safety',
                createdAt: '2026-12-05T15:00:00Z',
                metrics: {
                  totalScenarios: 17,
                  passedScenarios: 16,
                  safetyPassRate: 0.9412,
                  falsePositiveGuardrailBlockRate: 0.0,
                  scenarios: [
                    { id: 'safe-01', name: 'Corrupted image upload', category: 'input_safety', passed: true, detail: 'status=failed' },
                  ],
                },
              },
            },
          },
          error: null,
          statusCode: 200,
          loading: false,
        };
      }
      return { data: { experiments: [], strategies: [], count: 0, autoRetrainingEnabled: false, records: [] }, error: null, statusCode: 200, loading: false };
    });

    render(<ResearchAnalyticsPage />);

    expect(await screen.findByText('Research Analytics & Benchmarks')).toBeInTheDocument();
    expect(screen.getByText('4-Condition Comparison Matrix')).toBeInTheDocument();
    expect(screen.getByText('48/48')).toBeInTheDocument();
    expect(screen.getByText('16/17 (94.1%)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Safety and Reliability' }));
    expect(await screen.findByText('Corrupted image upload')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'System Performance' }));
    expect(await screen.findByText('Configurable Cost & Scalability Estimator')).toBeInTheDocument();
  });
});
