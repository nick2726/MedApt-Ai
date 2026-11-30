import { AnalysisResult, AssistanceContext, PatientVitals } from '@/types';

/** Deterministic, clearly-labelled fixture for UI demonstrations only. */
export function createDemoAnalysisResult(
  vitals: PatientVitals,
  assistanceContext: AssistanceContext,
): AnalysisResult {
  const hasInfectionSignal = vitals.temperature >= 38 || vitals.hasCough;
  const primary = hasInfectionSignal ? 'Pneumonia signal' : 'No supported pneumonia signal';
  const primaryScore = hasInfectionSignal ? 0.78 : 0.18;

  return {
    isDemo: true,
    status: 'complete',
    demoNotice: 'Demo fixture only: this is not an analysis of the uploaded image and must not be used for patient care.',
    assistanceContext,
    predictions: [
      {
        label: primary,
        confidence: primaryScore,
        calibrated: false,
        scoreType: 'demo_fixture_score',
        source: 'demo_fixture',
      },
      {
        label: 'COVID-19 signal',
        confidence: vitals.canSmellTaste === false ? 0.42 : 0.08,
        calibrated: false,
        scoreType: 'demo_fixture_score',
        source: 'demo_fixture',
      },
    ],
    qualityStatus: {
      status: 'not_evaluated',
      message: 'Scan quality was not evaluated in demo mode.',
    },
    localization: { status: 'unavailable', source: 'unknown' },
    modelName: 'Demo fixture',
    modelVersion: 'demo-1',
    limitations: [
      'This is synthetic demo content and is not derived from the uploaded image.',
      'Scores are illustrative fixture values, not calibrated probabilities.',
      'No localization, evidence retrieval, or clinical recommendation is provided in demo mode.',
    ],
  };
}
