import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import FindingEvidenceExplorer from './FindingEvidenceExplorer';
import { DEFAULT_ASSISTANCE_CONTEXT, NormalizedAnalysisResult } from '@/types';

const result: NormalizedAnalysisResult = {
  raw: {},
  status: 'complete',
  predictions: [{ label: 'Pneumonia signal', confidence: 0.72, calibrated: false, scoreType: 'uncalibrated_model_score', source: 'image_model' }],
  clinicalHeuristicPredictions: [{ label: 'Cough context', confidence: 0.4, calibrated: false, scoreType: 'heuristic_score', source: 'clinical_heuristic' }],
  topPrediction: { label: 'Pneumonia signal', confidence: 0.72, calibrated: false, scoreType: 'uncalibrated_model_score', source: 'image_model' },
  assistanceContext: DEFAULT_ASSISTANCE_CONTEXT,
  qualityStatus: { status: 'passed', message: 'Quality checks passed.' },
  localization: { status: 'unavailable' },
  modelName: 'Test model',
  modelVersion: 'test-version',
  limitations: ['Clinician review remains required.'],
  evidence: { status: 'unavailable', citations: [], message: 'No approved evidence provider is configured.' },
  sourceNotes: [],
  isDemo: false,
};

describe('FindingEvidenceExplorer', () => {
  it('separates image suggestions from heuristic context and reports unavailable evidence', () => {
    render(<FindingEvidenceExplorer result={result} />);
    expect(screen.getAllByText('Pneumonia signal').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Cough context').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('No approved evidence provider is configured.')).toBeInTheDocument();
    expect(screen.getByText(/not a verified clinical observation/i)).toBeInTheDocument();
  });

  it('records a finding question without inventing an answer', () => {
    render(<FindingEvidenceExplorer result={result} />);
    const input = screen.getByLabelText(/question about this finding/i);
    fireEvent.change(input, { target: { value: 'What supports this signal?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Inspect evidence' }));
    expect(screen.getByText(/Question captured in this session:/i)).toBeInTheDocument();
    expect(screen.getByText(/answer is unavailable/i)).toBeInTheDocument();
  });
});
