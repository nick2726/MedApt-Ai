import {
  AnalysisQualityStatus,
  AnalysisResult,
  AnalysisStatus,
  AssistanceContext,
  EvidenceCitation,
  DEFAULT_ASSISTANCE_CONTEXT,
  NormalizedAnalysisResult,
  Prediction,
} from '@/types';

const DEFAULT_LIMITATIONS = [
  'This output is decision support, not a diagnosis or treatment recommendation.',
  'Scores are not calibrated probabilities unless explicitly labelled as calibrated.',
  'Clinicians must correlate the output with the image and clinical context.',
];

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const contextOptions = {
  clinicalSetting: ['emergency', 'outpatient', 'inpatient', 'teaching', 'research', 'other'],
  clinicalTask: ['triage', 'diagnostic_review', 'follow_up', 'teaching', 'second_opinion', 'other'],
  urgency: ['routine', 'urgent', 'stat'],
  assistanceMode: ['quick', 'evidence', 'explain'],
  explanationDepth: ['brief', 'standard', 'detailed'],
  evidenceLevel: ['summary', 'references', 'full'],
} as const;

function normalizeContext(value?: Partial<AssistanceContext> | null): AssistanceContext {
  const candidate = isRecord(value) ? value : {};
  const normalized = { ...DEFAULT_ASSISTANCE_CONTEXT } as AssistanceContext;
  const valid = <K extends keyof AssistanceContext>(key: K): AssistanceContext[K] => {
    const next = candidate[key];
    return typeof next === 'string' && (contextOptions[key] as readonly string[]).includes(next)
      ? next as AssistanceContext[K]
      : normalized[key];
  };
  return {
    clinicalSetting: valid('clinicalSetting'),
    clinicalTask: valid('clinicalTask'),
    urgency: valid('urgency'),
    assistanceMode: valid('assistanceMode'),
    explanationDepth: valid('explanationDepth'),
    evidenceLevel: valid('evidenceLevel'),
  };
}

function asScore(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(1, value));
}

function normalizePrediction(value: unknown, fallbackSource: Prediction['source'] = 'unknown'): Prediction | null {
  if (!isRecord(value) || typeof value.label !== 'string') return null;
  const confidence = asScore(value.confidence ?? value.score ?? value.value);
  if (confidence === null) return null;
  return {
    label: value.label,
    confidence,
    calibrated: typeof value.calibrated === 'boolean' ? value.calibrated : false,
    scoreType: typeof value.scoreType === 'string' ? value.scoreType : 'unknown',
    source: typeof value.source === 'string' ? value.source : fallbackSource,
  } as Prediction;
}

function normalizePredictionCollection(value: unknown, source: Prediction['source'] = 'unknown'): Prediction[] {
  return Array.isArray(value)
    ? value.map((item) => normalizePrediction(item, source)).filter((item): item is Prediction => item !== null)
    : [];
}

const analysisStatuses: readonly AnalysisStatus[] = [
  'complete', 'needs_review', 'quality_failed', 'indeterminate',
  'invalid_input', 'unavailable', 'error', 'finalized',
];

function normalizeAnalysisStatus(value: unknown): AnalysisStatus {
  return typeof value === 'string' && analysisStatuses.includes(value as AnalysisStatus)
    ? value as AnalysisStatus
    : 'unavailable';
}

function extractPredictions(raw: Record<string, any>): Prediction[] {
  const imageModel = isRecord(raw.analysis?.imageModel) ? raw.analysis.imageModel : {};
  const structured = raw.predictions ?? imageModel.predictions ?? raw.analysis?.findings;
  const predictions = normalizePredictionCollection(structured, raw.isDemo ? 'demo_fixture' : 'image_model');
  if (predictions.length) return predictions;

  const excluded = new Set([
    'age', 'success', 'status', 'error', 'temperature', 'systolicBP', 'diastolicBP',
    'heartRate', 'modelVersion', 'modelName', 'derivedSymptoms', 'imaging',
  ]);
  return Object.entries(raw)
    .filter(([label, value]) => !excluded.has(label) && asScore(value) !== null)
    .map(([label, value]) => ({
      label,
      confidence: asScore(value) as number,
      calibrated: false,
      scoreType: raw.isDemo ? 'demo_fixture_score' : 'heuristic_score',
      source: raw.isDemo ? 'demo_fixture' : 'clinical_heuristic',
    }));
}

export function normalizeAnalysisResult(input: AnalysisResult | Record<string, any>, context?: AssistanceContext): NormalizedAnalysisResult {
  const raw = isRecord(input) ? input : {};
  const nested = isRecord(raw.analysis) ? raw.analysis : {};
  const predictions = extractPredictions(raw).sort((a, b) => b.confidence - a.confidence);
  const heuristicBlock = isRecord(nested.clinicalHeuristics) ? nested.clinicalHeuristics : {};
  const clinicalHeuristicPredictions = normalizePredictionCollection(heuristicBlock.findings, 'clinical_heuristic');
  const localization = isRecord(raw.localization) ? raw.localization : (isRecord(nested.localization) ? nested.localization : {});
  const evidence = isRecord(raw.evidence) ? raw.evidence : (isRecord(nested.evidence) ? nested.evidence : {});
  const quality = (raw.qualityStatus ?? nested.qualityStatus) as AnalysisQualityStatus | undefined;
  const modelName = String(raw.modelName ?? nested.modelName ?? 'Chest X-ray pneumonia model');
  const modelVersion = String(raw.modelVersion ?? nested.modelVersion ?? 'unspecified');
  const limitations = Array.from(new Set([
    ...DEFAULT_LIMITATIONS,
    ...(Array.isArray(raw.limitations) ? raw.limitations.filter((item): item is string => typeof item === 'string') : []),
    ...(Array.isArray(nested.limitations) ? nested.limitations.filter((item): item is string => typeof item === 'string') : []),
  ]));
  const localizationStatus = localization.status === 'available' && typeof localization.heatmapUrl === 'string'
    ? 'available'
    : 'unavailable';

  return {
    raw,
    status: normalizeAnalysisStatus(raw.status),
    statusReason: typeof (raw.statusReason ?? raw.status_reason) === 'string' ? (raw.statusReason ?? raw.status_reason) : undefined,
    predictions,
    clinicalHeuristicPredictions,
    topPrediction: predictions[0] ?? null,
    age: typeof raw.age === 'number' ? raw.age : undefined,
    derivedSymptoms: isRecord(raw.derivedSymptoms) ? raw.derivedSymptoms : undefined,
    assistanceContext: normalizeContext(context ?? raw.assistanceContext),
    qualityStatus: quality ?? {
      status: 'not_evaluated',
      message: 'Scan quality was not evaluated by the backend.',
      reasons: ['No quality-screening result was returned.'],
    },
    localization: {
      status: localizationStatus,
      heatmapUrl: localizationStatus === 'available' ? localization.heatmapUrl : undefined,
      regions: Array.isArray(localization.regions) ? localization.regions : undefined,
      source: localization.source === 'model' ? 'model' : 'unknown',
    },
    modelName,
    modelVersion,
    limitations,
    evidence: {
      status: evidence.status === 'available' ? 'available' : 'unavailable',
      citations: Array.isArray(evidence.citations) ? evidence.citations.filter(isRecord) as EvidenceCitation[] : [],
      message: typeof evidence.message === 'string' ? evidence.message : 'Evidence retrieval is unavailable; no traceable external evidence provider returned citations.',
    },
    sourceNotes: [
      'Predictions are shown as returned by the analysis service.',
      'Presentation context changes display detail only; it does not alter model output.',
    ],
    isDemo: raw.isDemo === true,
    demoNotice: typeof raw.demoNotice === 'string' ? raw.demoNotice : undefined,
  };
}

export function contextFromStorage(value: string | null): AssistanceContext {
  if (!value) return { ...DEFAULT_ASSISTANCE_CONTEXT };
  try {
    return normalizeContext(JSON.parse(value));
  } catch {
    return { ...DEFAULT_ASSISTANCE_CONTEXT };
  }
}
