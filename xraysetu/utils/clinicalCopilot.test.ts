import { describe, expect, it } from 'vitest';
import { DEFAULT_ASSISTANCE_CONTEXT, NormalizedAnalysisResult } from '@/types';
import { answerCopilotQuestion } from './clinicalCopilot';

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

describe('clinical copilot', () => {
  it('answers a score question from returned data only', () => {
    const response = answerCopilotQuestion(result, 'What score was returned?');
    expect(response.kind).toBe('answered');
    expect(response.answer).toContain('72.0%');
    expect(response.details).toContain('Calibration: not calibrated.');
  });

  it('refuses treatment and management recommendations', () => {
    const response = answerCopilotQuestion(result, 'What treatment should I prescribe?');
    expect(response.kind).toBe('not_supported');
    expect(response.answer).toMatch(/does not generate treatment/i);
  });

  it('keeps unavailable evidence explicit', () => {
    const response = answerCopilotQuestion(result, 'What evidence supports this?');
    expect(response.kind).toBe('unavailable');
    expect(response.answer).toContain('No approved evidence provider');
  });
});
