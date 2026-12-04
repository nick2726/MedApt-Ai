import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ASSISTANCE_CONTEXT, NormalizedAnalysisResult } from '@/types';
import ExplainabilityPanel from './ExplainabilityPanel';

const result: NormalizedAnalysisResult = {
  raw: {},
  status: 'complete',
  predictions: [{ label: 'Pneumonia signal', confidence: 0.72, calibrated: false, scoreType: 'uncalibrated_model_score', source: 'image_model' }],
  clinicalHeuristicPredictions: [{ label: 'Cough context', confidence: 0.4, calibrated: false, scoreType: 'heuristic_score', source: 'clinical_heuristic' }],
  topPrediction: { label: 'Pneumonia signal', confidence: 0.72, calibrated: false, scoreType: 'uncalibrated_model_score', source: 'image_model' },
  assistanceContext: DEFAULT_ASSISTANCE_CONTEXT,
  qualityStatus: { status: 'passed', message: 'Technical checks passed.' },
  localization: { status: 'unavailable' },
  modelName: 'Test model',
  modelVersion: 'test-version',
  limitations: ['Clinician review remains required.'],
  evidence: { status: 'unavailable', citations: [], message: 'Evidence unavailable.' },
  sourceNotes: [],
  isDemo: false,
};

describe('ExplainabilityPanel', () => {
  it('discloses score provenance and unavailable localization without causal claims', () => {
    render(<ExplainabilityPanel result={result} />);
    expect(screen.getByText(/transparent provenance/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Localization and attribution' }));
    expect(screen.getByText(/No model-provided localization overlay was returned/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Returned outputs and score meaning' }));
    expect(screen.getByText('uncalibrated_model_score · Not calibrated · image_model')).toBeInTheDocument();
    expect(screen.getByText(/must not be interpreted as calibrated model probabilities/i)).toBeInTheDocument();
    expect(screen.getByText(/does not create a diagnosis, treatment plan, or causal claim/i)).toBeInTheDocument();
  });
});
