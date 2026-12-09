import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_ASSISTANCE_CONTEXT, NormalizedAnalysisResult } from '@/types';
import { apiRequest } from '@/utils/apiClient';
import ControlledToolPanel from './ControlledToolPanel';

vi.mock('@/utils/apiClient', () => ({
  apiRequest: vi.fn(),
}));

const mockedApi = vi.mocked(apiRequest);

const result: NormalizedAnalysisResult = {
  raw: {},
  status: 'complete',
  predictions: [{ label: 'Pneumonia signal', confidence: 0.72, calibrated: false, scoreType: 'uncalibrated_model_score', source: 'image_model' }],
  clinicalHeuristicPredictions: [],
  topPrediction: { label: 'Pneumonia signal', confidence: 0.72, calibrated: false, scoreType: 'uncalibrated_model_score', source: 'image_model' },
  assistanceContext: DEFAULT_ASSISTANCE_CONTEXT,
  qualityStatus: { status: 'passed', message: 'Technical checks passed.' },
  localization: { status: 'unavailable' },
  modelName: 'Test model',
  modelVersion: 'test-version',
  limitations: [],
  evidence: { status: 'unavailable', citations: [], message: 'Evidence unavailable.' },
  sourceNotes: [],
  isDemo: false,
};

describe('ControlledToolPanel', () => {
  it('shows a proposal and requires approval before running a tool', () => {
    render(<ControlledToolPanel result={result} />);
    const input = screen.getByLabelText('Question for controlled tool layer');
    fireEvent.change(input, { target: { value: 'What is the technical quality status?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Propose tool' }));
    expect(screen.getByText('Read technical quality status')).toBeInTheDocument();
    expect(screen.queryByText('Technical checks passed.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Approve and run locally/i }));
    expect(screen.getByText(/Technical checks passed\./)).toBeInTheDocument();
  });

  it('connects to backend restricted /api/mcp/tools when analysisId exists', async () => {
    mockedApi.mockImplementation(async ({ endpoint, method }) => {
      if (endpoint === '/api/mcp/tools' && method === 'GET') {
        return {
          data: {
            tools: [
              { name: 'read_case_summary', description: 'Read authorized case summary', readOnly: true },
              { name: 'lookup_model_card', description: 'Model card metadata', readOnly: true },
            ],
          },
          error: null,
          statusCode: 200,
          loading: false,
        };
      }
      if (endpoint === '/api/mcp/tools' && method === 'POST') {
        return {
          data: { tool: 'read_case_summary', readOnly: true, data: { status: 'complete', humanReviewStatus: 'unreviewed' } },
          error: null,
          statusCode: 200,
          loading: false,
        };
      }
      return { data: {}, error: null, statusCode: 200, loading: false };
    });

    render(<ControlledToolPanel result={{ ...result, raw: { analysisId: 'case-123' } }} />);
    expect(await screen.findByText(/Restricted MCP \(2 read-only tools\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Approve and call \/api\/mcp\/tools/i }));
    expect(await screen.findByText(/"humanReviewStatus": "unreviewed"/)).toBeInTheDocument();
  });
});
