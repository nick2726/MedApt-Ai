import { describe, expect, it } from 'vitest';
import { assistancePlan } from './assistanceAdaptation';
import { DEFAULT_ASSISTANCE_CONTEXT } from '@/types';

describe('assistancePlan', () => {
  it('prioritizes review status for stat triage without changing inference', () => {
    const plan = assistancePlan({ ...DEFAULT_ASSISTANCE_CONTEXT, urgency: 'stat', clinicalTask: 'triage' });
    expect(plan.priority).toBe('urgent');
    expect(plan.focus).toContain('Review status and quality warnings first');
    expect(plan.rationale).toContain('does not change');
  });

  it('prioritizes provenance for research and full evidence detail', () => {
    const plan = assistancePlan({ ...DEFAULT_ASSISTANCE_CONTEXT, clinicalSetting: 'research', evidenceLevel: 'full' });
    expect(plan.priority).toBe('provenance');
    expect(plan.focus).toContain('Evidence availability and source traceability');
    expect(plan.rationale).toContain('unavailable evidence remains unavailable');
  });
});
