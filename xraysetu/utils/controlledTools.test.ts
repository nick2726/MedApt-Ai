import { describe, expect, it } from 'vitest';
import { DEFAULT_ASSISTANCE_CONTEXT, NormalizedAnalysisResult } from '@/types';
import { executeControlledTool, proposeControlledTool } from './controlledTools';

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

describe('controlled tools', () => {
  it('proposes and executes only an allowlisted read-only quality tool', () => {
    const proposal = proposeControlledTool('Read the image quality warning');
    expect(proposal?.tool).toBe('get_quality_status');
    const output = executeControlledTool(proposal!.tool, result);
    expect(output.values).toContain('Technical checks passed.');
  });

  it('does not propose tools for external retrieval or writes', () => {
    expect(proposeControlledTool('Search the literature and recommend treatment')).toBeNull();
    expect(proposeControlledTool('Finalize the diagnosis')).toBeNull();
  });
});
