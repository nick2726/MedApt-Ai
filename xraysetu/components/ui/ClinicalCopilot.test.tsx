import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ASSISTANCE_CONTEXT, NormalizedAnalysisResult } from '@/types';
import ClinicalCopilot from './ClinicalCopilot';

const result: NormalizedAnalysisResult = {
  raw: {},
  status: 'complete',
  predictions: [{ label: 'Pneumonia signal', confidence: 0.72, calibrated: false, scoreType: 'uncalibrated_model_score', source: 'image_model' }],
  clinicalHeuristicPredictions: [],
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

describe('ClinicalCopilot', () => {
  it('answers a supported question and refuses treatment advice', () => {
    render(<ClinicalCopilot result={result} />);
    const input = screen.getByLabelText('Question for clinical copilot');
    fireEvent.change(input, { target: { value: 'What score was returned?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask copilot' }));
    expect(screen.getByText(/Returned score and provenance/i)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'What treatment should I prescribe?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask copilot' }));
    expect(screen.getByText(/does not generate treatment/i)).toBeInTheDocument();
  });
});
