import { describe, expect, it } from 'vitest';
import { assessEvidenceConflicts, conflictSummary } from './evidenceConflict';

const baseResult = {
  predictions: [{ label: 'Pneumonia signal', confidence: 0.7, source: 'image_model' as const }],
  clinicalHeuristicPredictions: [],
};

describe('evidence conflict engine', () => {
  it('does not infer conflict when relations are absent', () => {
    const assessments = assessEvidenceConflicts({
      ...baseResult,
      evidence: {
        status: 'available',
        citations: [{ title: 'Unlinked review', summary: 'Text without an explicit relation.' }],
      },
    });

    expect(assessments[0].status).toBe('not_assessable');
    expect(assessments[0].summary).toContain('No finding-linked evidence');
    expect(conflictSummary(assessments)).toEqual({ conflict: 0, support: 0, not_assessable: 1 });
  });

  it('does not assess citations when the normalized evidence status is unavailable', () => {
    const assessments = assessEvidenceConflicts({
      ...baseResult,
      evidence: {
        status: 'unavailable',
        citations: [{ findingLabel: 42 as unknown as string, relation: 'contradicts', title: 'Malformed record' }],
      },
    });

    expect(assessments[0].status).toBe('not_assessable');
    expect(() => assessEvidenceConflicts({
      ...baseResult,
      evidence: { status: 'available', citations: [{ findingLabel: 42 as unknown as string, relation: 'contradicts' }] },
    })).not.toThrow();
  });

  it('reports explicit support and contradiction for the same finding', () => {
    const assessments = assessEvidenceConflicts({
      ...baseResult,
      evidence: {
        status: 'available',
        citations: [
          { id: 'support-1', findingLabel: 'Pneumonia signal', relation: 'supports', title: 'Guideline A', source: 'approved-provider' },
          { id: 'conflict-1', findingLabel: 'Pneumonia signal', relation: 'contradicts', title: 'Review B', source: 'approved-provider' },
        ],
      },
    });

    expect(assessments[0].status).toBe('conflict');
    expect(assessments[0].citations).toHaveLength(2);
    expect(conflictSummary(assessments)).toEqual({ conflict: 1, support: 0, not_assessable: 0 });
  });
});
