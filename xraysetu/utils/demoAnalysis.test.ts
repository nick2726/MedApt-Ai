import { describe, expect, it } from 'vitest';
import { createDemoAnalysisResult } from './demoAnalysis';
import { DEFAULT_ASSISTANCE_CONTEXT } from '@/types';

describe('demo analysis separation', () => {
  it('is deterministic and explicitly labelled as synthetic', () => {
    const vitals = {
      temperature: 39,
      systolicBP: 120,
      diastolicBP: 80,
      heartRate: 80,
      birthdate: '1990-01-01',
      gender: 'unspecified',
      hasCough: true,
      hasHeadaches: false,
      canSmellTaste: true,
    };
    const first = createDemoAnalysisResult(vitals, DEFAULT_ASSISTANCE_CONTEXT);
    const second = createDemoAnalysisResult(vitals, DEFAULT_ASSISTANCE_CONTEXT);
    expect(first).toEqual(second);
    expect(first.isDemo).toBe(true);
    expect(first.demoNotice).toMatch(/not an analysis of the uploaded image/i);
    expect(first.predictions?.every((prediction) => prediction.source === 'demo_fixture')).toBe(true);
    expect(first.localization?.status).toBe('unavailable');
  });
});
