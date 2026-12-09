import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import EvaluationPage from './page';
import { apiRequest } from '@/utils/apiClient';

vi.mock('@/components/ProtectedRoute', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/utils/apiClient', () => ({
  apiRequest: vi.fn(),
}));

const mockedApiRequest = vi.mocked(apiRequest);

describe('EvaluationPage', () => {
  afterEach(() => vi.clearAllMocks());

  it('displays active model provenance and explicit unavailable clinical evaluation notice', async () => {
    mockedApiRequest.mockResolvedValueOnce({
      data: {
        model: {
          model_id: 'bundled-pneumonia-cnn-v1',
          model_name: 'Bundled chest X-ray pneumonia classifier',
          architecture: '5-block Sequential CNN',
          input_size: [150, 150],
          input_channels: 1,
          preprocessing_version: 'preproc-v2.0-gray150-unit',
          decision_threshold: 0.5,
          training_provenance_status: 'unknown_bundled_artifact',
          clinical_validation_status: 'unvalidated_research_prototype',
          limitations: ['Uncalibrated output.'],
          checksum: {
            verified: true,
            sha256: '4008b9e8',
            versionTag: 'sha256:4008b9e8d1ab21c5',
            sizeBytes: 10056196,
          },
        },
        runtimeTelemetry: {
          totalAnalyses: 3,
          qualityCounts: { passed: 2, failed: 1 },
          qualityRejectionRate: 0.3333,
          abstentionCount: 1,
          abstentionRate: 0.3333,
          latencySampleCount: 2,
          meanLatencyMs: 250.5,
          p95LatencyMs: 310.0,
        },
        systemBenchmark: null,
        clinicalEvaluation: {
          status: 'unavailable',
          reason: 'No approved labelled patient-level dataset has been supplied on the server.',
        },
      },
      error: null,
      statusCode: 200,
      loading: false,
    });

    render(<EvaluationPage />);

    expect(await screen.findByText('AI Performance & Reliability Dashboard')).toBeInTheDocument();
    expect(screen.getByText('bundled-pneumonia-cnn-v1')).toBeInTheDocument();
    expect(screen.getByText(/Clinical performance metrics unavailable/i)).toBeInTheDocument();
  });
});
