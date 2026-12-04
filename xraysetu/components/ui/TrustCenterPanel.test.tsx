import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ASSISTANCE_CONTEXT, NormalizedAnalysisResult } from '@/types';
import TrustCenterPanel from './TrustCenterPanel';

const result: NormalizedAnalysisResult = {
  raw: { humanReview: { status: 'unreviewed' }, audit: { eventCount: 2 } },
  status: 'complete',
  predictions: [],
  clinicalHeuristicPredictions: [],
  topPrediction: null,
  assistanceContext: DEFAULT_ASSISTANCE_CONTEXT,
  qualityStatus: { status: 'needs_review', message: 'Quality needs review.' },
  localization: { status: 'unavailable' },
  modelName: 'Test model',
  modelVersion: 'test-version',
  limitations: [],
  evidence: { status: 'unavailable', citations: [], message: 'Evidence unavailable.' },
  sourceNotes: [],
  isDemo: true,
};

describe('TrustCenterPanel', () => {
  it('shows unavailable capabilities and synthetic-demo status explicitly', () => {
    render(<TrustCenterPanel result={result} />);
    expect(screen.getByText('Trust center')).toBeInTheDocument();
    expect(screen.getAllByText('Unavailable', { selector: 'strong' }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Clinical evaluation metrics, fairness conclusions/i)).toBeInTheDocument();
    expect(screen.getByText(/synthetic demo fixture/i)).toBeInTheDocument();
  });
});
