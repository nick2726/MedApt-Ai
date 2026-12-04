import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ASSISTANCE_CONTEXT, NormalizedAnalysisResult } from '@/types';
import EvidenceConflictEngine from './EvidenceConflictEngine';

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
  limitations: [],
  evidence: {
    status: 'available',
    citations: [
      { title: 'Guideline A', source: 'approved-provider', findingLabel: 'Pneumonia signal', relation: 'supports', summary: 'Explicit support.' },
      { title: 'Review B', source: 'approved-provider', findingLabel: 'Pneumonia signal', relation: 'contradicts', summary: 'Explicit contradiction.' },
    ],
  },
  sourceNotes: [],
  isDemo: false,
};

describe('EvidenceConflictEngine', () => {
  it('renders explicit conflict without deriving it from scores', () => {
    render(<EvidenceConflictEngine result={result} />);
    expect(screen.getAllByText('Explicit conflict').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/both explicit support and explicit contradiction/i)).toBeInTheDocument();
    expect(screen.getByText('Guideline A')).toBeInTheDocument();
    expect(screen.getByText('Review B')).toBeInTheDocument();
  });
});
