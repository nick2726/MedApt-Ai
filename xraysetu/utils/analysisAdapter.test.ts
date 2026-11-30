import { describe, expect, it } from 'vitest';
import { normalizeAnalysisResult } from './analysisAdapter';

const context = {
  clinicalSetting: 'emergency' as const,
  clinicalTask: 'triage' as const,
  urgency: 'stat' as const,
  assistanceMode: 'evidence' as const,
  explanationDepth: 'brief' as const,
  evidenceLevel: 'references' as const,
};

describe('normalizeAnalysisResult', () => {
  it('normalizes structured provenance and status', () => {
    const result = normalizeAnalysisResult({
      status: 'indeterminate',
      statusReason: 'Model output was incomplete.',
      predictions: [{ label: 'Pneumonia', score: 0.6, scoreType: 'uncalibrated_model_score', source: 'image_model' }],
      qualityStatus: { status: 'passed', message: 'Technical checks passed.' },
      evidence: { status: 'unavailable', citations: [] },
      localization: { status: 'unavailable' },
    }, context);

    expect(result.status).toBe('indeterminate');
    expect(result.statusReason).toContain('incomplete');
    expect(result.topPrediction?.source).toBe('image_model');
    expect(result.evidence.status).toBe('unavailable');
    expect(result.localization.status).toBe('unavailable');
  });

  it('normalizes serialized snake_case status reasons', () => {
    const result = normalizeAnalysisResult({ status: 'finalized', status_reason: 'Clinician finalized.' });
    expect(result.status).toBe('finalized');
    expect(result.statusReason).toBe('Clinician finalized.');
  });

  it('keeps invalid and unavailable states explicit', () => {
    expect(normalizeAnalysisResult({ status: 'invalid_input' }).status).toBe('invalid_input');
    expect(normalizeAnalysisResult({ status: 'unknown-status' }).status).toBe('unavailable');
  });

  it('does not invent localization or evidence', () => {
    const result = normalizeAnalysisResult({ predictions: [{ label: 'signal', confidence: 0.4 }] });
    expect(result.localization.heatmapUrl).toBeUndefined();
    expect(result.evidence.citations).toEqual([]);
    expect(result.evidence.status).toBe('unavailable');
  });
});
