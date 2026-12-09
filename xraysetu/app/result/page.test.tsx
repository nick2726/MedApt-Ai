import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ResultPage from './page';
import { apiRequest } from '@/utils/apiClient';

let currentSearch = '';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(currentSearch),
}));

vi.mock('@/components/ProtectedRoute', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/utils/apiClient', () => ({
  apiRequest: vi.fn(),
}));

const mockedApiRequest = vi.mocked(apiRequest);

describe('ResultPage states and persisted loading', () => {
  afterEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    currentSearch = '';
  });

  it('shows empty recovery state when no active session exists', async () => {
    render(<ResultPage />);
    expect(await screen.findByText('No active analysis session')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Start analysis/i })).toHaveAttribute('href', '/dashboard/analysis/new');
  });

  it('loads persisted analysis by query analysisId and shows verified audit badge', async () => {
    currentSearch = 'analysisId=analysis-123';
    mockedApiRequest.mockImplementation(async ({ endpoint }) => {
      if (endpoint === '/api/analyses/analysis-123') {
        return {
          data: {
            id: 'analysis-123',
            status: 'complete',
            status_reason: '',
            is_demo: false,
            human_review_status: 'unreviewed',
            model_name: 'Bundled chest X-ray pneumonia classifier',
            model_version: 'sha256:abc',
            quality_result: { status: 'passed', message: 'Technical checks passed.' },
            assistance_context: {
              clinicalSetting: 'outpatient',
              clinicalTask: 'diagnostic_review',
              urgency: 'routine',
              assistanceMode: 'quick',
              explanationDepth: 'standard',
              evidenceLevel: 'summary',
            },
            model_output: {
              analysis: {
                imageModel: {
                  predictions: [{
                    label: 'No pneumonia signal',
                    rawScore: 0.14,
                    scoreType: 'uncalibrated_model_score',
                    calibrated: false,
                    source: 'image_model',
                  }],
                },
              },
              localization: { status: 'unavailable', source: 'unknown' },
            },
            events: [{ event_type: 'analysis_created', created_at: '2026-01-01T10:00:00Z' }],
          },
          error: null,
          statusCode: 200,
          loading: false,
        };
      }
      if (endpoint === '/api/analyses/analysis-123/audit-verify') {
        return {
          data: { analysisId: 'analysis-123', integrity: { valid: true, eventCount: 1 } },
          error: null,
          statusCode: 200,
          loading: false,
        };
      }
      return {
        data: {
          status: 'ok',
          integrations: {
            rag: { enabled: false, status: 'disabled', issues: [] },
            mcp: { enabled: false, status: 'disabled', issues: [] },
            security: { serverSideSecrets: true, allowedOriginsConfigured: true, auditMode: 'minimal', auditStatus: 'configured' },
          },
        },
        error: null,
        statusCode: 200,
        loading: false,
      };
    });

    render(<ResultPage />);

    expect(await screen.findByText('Audit chain: Verified')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'AI Findings' }));
    expect(screen.getByText('No pneumonia signal')).toBeInTheDocument();
  });

  it('shows error recovery UI when loading persisted analysis fails', async () => {
    currentSearch = 'analysisId=missing-id';
    mockedApiRequest.mockResolvedValueOnce({
      data: null,
      error: new Error('Analysis not found'),
      statusCode: 404,
      loading: false,
    });

    render(<ResultPage />);

    expect(await screen.findByText('Unable to load analysis')).toBeInTheDocument();
    expect(screen.getByText('Analysis not found')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('switches assistance modes cleanly and renders decision replay + disagreement UI', async () => {
    currentSearch = 'analysisId=analysis-456';
    mockedApiRequest.mockImplementation(async ({ endpoint }) => {
      if (endpoint === '/api/analyses/analysis-456') {
        return {
          data: {
            id: 'analysis-456',
            status: 'complete',
            is_demo: false,
            human_review_status: 'unreviewed',
            model_name: 'Bundled CNN',
            model_version: 'sha256:abc',
            quality_result: { status: 'passed', message: 'Passed.' },
            assistance_context: {
              clinicalSetting: 'inpatient',
              clinicalTask: 'diagnostic_review',
              urgency: 'routine',
              assistanceMode: 'focused_review',
              explanationDepth: 'standard',
              evidenceLevel: 'references',
            },
            model_output: {
              rawScore: 0.77,
              analysis: { imageModel: { predictions: [{ label: 'Pneumonia', rawScore: 0.77, scoreType: 'uncalibrated_model_score' }] } },
              localization: { status: 'unavailable' },
            },
            events: [],
          },
          error: null,
          statusCode: 200,
          loading: false,
        };
      }
      if (endpoint === '/api/analyses/analysis-456/adapt-mode') {
        return {
          data: {
            policy: {
              policyVersion: 'policy-v3.0-deterministic',
              assistanceMode: 'teaching',
              presentation: { informationDensity: 'educational', explanationDepth: 'explanatory', presentationOrder: ['medical_terminology'], terminologyComplexity: 'pedagogical_glossary', evidenceVisibility: 'educational_references', maxEvidenceItems: 3, reviewInterfaceFocus: 'Teaching' },
              invariants: { rawScore: 0.77, abstained: false, policyState: 'analysis_available', criticalWarnings: [], humanReviewRequired: true, clinicianCompetenceInferred: false },
              sections: {
                medicalTerminology: [{ term: 'Raw Sigmoid Score', explanation: 'Pixel-level uncalibrated output.' }],
                anatomyAndConcepts: ['Bilateral lung fields and costophrenic angles.'],
              },
            },
            explanation: {
              explanationVersion: 'exp-v3.0-grounded',
              provider: 'deterministic_grounded_fallback',
              llmStatus: 'fallback_unavailable',
              assistanceMode: 'teaching',
              modelFindings: 'Positive screening signal.',
              contextAwareExplanation: 'Educational explanation grounded in verified telemetry.',
              supportingEvidenceIds: [],
              modelLimitations: [],
              uncertaintyInformation: 'Low uncertainty',
              outstandingReviewRequirements: [],
              unsupportedOrUnansweredQuestions: [],
            },
            guardrails: { output: { passed: true, state: 'passed' } },
          },
          error: null,
          statusCode: 200,
          loading: false,
        };
      }
      return { data: {}, error: null, statusCode: 200, loading: false };
    });

    render(<ResultPage />);

    expect(await screen.findByText('Clinical Workspace')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'AI Findings' }));
    expect(screen.getByText('Pneumonia')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Clinical Review' }));
    expect(screen.getByText('Doctor–AI Disagreement Record')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Decision History' }));
    expect(screen.getByText('Decision replay timeline')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'AI Findings' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Teaching' }));
    expect(await screen.findByText(/Educational explanation grounded in verified telemetry/i)).toBeInTheDocument();
  });
});
