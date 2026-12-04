import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ASSISTANCE_CONTEXT } from '@/types';
import AdaptiveAssistancePanel from './AdaptiveAssistancePanel';

describe('AdaptiveAssistancePanel', () => {
  it('explains stat presentation emphasis and keeps clinician authority explicit', () => {
    render(<AdaptiveAssistancePanel context={{ ...DEFAULT_ASSISTANCE_CONTEXT, urgency: 'stat', clinicalTask: 'triage' }} />);
    expect(screen.getByText('Priority-first presentation')).toBeInTheDocument();
    expect(screen.getByText('Review status and quality warnings first')).toBeInTheDocument();
    expect(screen.getByText(/does not change the underlying analysis/i)).toBeInTheDocument();
  });
});
