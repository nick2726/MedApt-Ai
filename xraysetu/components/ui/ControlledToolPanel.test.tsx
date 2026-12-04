import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ASSISTANCE_CONTEXT, NormalizedAnalysisResult } from '@/types';
import ControlledToolPanel from './ControlledToolPanel';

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
});
