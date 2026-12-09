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

  it('normalizes Phase 2 calibration, uncertainty, abstention, and attribution artifacts', () => {
    const result = normalizeAnalysisResult({
      status: 'indeterminate',
      statusReason: 'Uncertain finding near threshold.',
      rawScore: 0.48,
      inferenceLatencyMs: 2828.4,
      calibration: {
        status: 'unavailable',
        method: 'none',
        calibratedProbability: null,
        rawScore: 0.48,
        artifactId: null,
        message: 'No held-out calibration artifact loaded.',
      },
      uncertainty: {
        method: 'mc_dropout',
        mcDropoutSupported: true,
        mcSamples: 12,
        meanScore: 0.48,
        epistemicStd: 0.09,
        predictiveEntropy: 0.998,
        expectedEntropy: 0.958,
        mutualInformation: 0.04,
        decisionBoundaryMargin: 0.02,
        uncertaintyLevel: 'high',
      },
      abstention: {
        abstained: true,
        policyState: 'uncertain_finding',
        reasons: ['High entropy near 0.50 boundary.'],
        humanReviewRequired: true,
        recommendedAction: 'Clinician review required.',
      },
      localization: {
        status: 'available',
        source: 'model',
        heatmapUrl: 'data:image/png;base64,primary',
        modelLayer: 'conv2d_4',
        modelVersion: 'pneumonia_cnn_v1.0',
        artifacts: { grad_cam: { label: 'Grad-CAM', heatmapUrl: 'data:image/png;base64,gc' } },
      },
    }, context);

    expect(result.rawScore).toBe(0.48);
    expect(result.inferenceLatencyMs).toBe(2828.4);
    expect(result.calibration?.status).toBe('unavailable');
    expect(result.calibration?.calibratedProbability).toBeNull();
    expect(result.uncertainty?.uncertaintyLevel).toBe('high');
    expect(result.abstention?.abstained).toBe(true);
    expect(result.abstention?.policyState).toBe('uncertain_finding');
    expect(result.localization.artifacts?.grad_cam?.label).toBe('Grad-CAM');
    expect(result.localization.modelLayer).toBe('conv2d_4');
  });
});
