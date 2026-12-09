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
  assistanceMode: [
    'focused_review',
    'detailed_review',
    'teaching',
    'specialist_review',
    'quick',
    'evidence',
    'explain',
  ],
  explanationDepth: ['brief', 'standard', 'detailed'],
  evidenceLevel: ['summary', 'references', 'full'],
} as const;

function normalizeContext(value?: Partial<AssistanceContext> | null): AssistanceContext {
  const candidate = isRecord(value) ? value : {};
  const normalized = { ...DEFAULT_ASSISTANCE_CONTEXT } as AssistanceContext;
  const valid = <K extends keyof AssistanceContext>(key: K): AssistanceContext[K] => {
    const next = candidate[key];
    return typeof next === 'string' && (contextOptions[key] as readonly string[]).includes(next)
      ? (next as AssistanceContext[K])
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
  const confidence = asScore(value.confidence ?? value.score ?? value.rawScore ?? value.value);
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
  'complete',
  'needs_review',
  'quality_failed',
  'indeterminate',
  'invalid_input',
  'unavailable',
  'error',
  'finalized',
];

function normalizeAnalysisStatus(value: unknown): AnalysisStatus {
  return typeof value === 'string' && analysisStatuses.includes(value as AnalysisStatus)
    ? (value as AnalysisStatus)
    : 'unavailable';
}

function extractPredictions(raw: Record<string, any>): Prediction[] {
  const modelOutput = isRecord(raw.model_output) ? raw.model_output : {};
  const nestedAnalysis = isRecord(raw.analysis) ? raw.analysis : (isRecord(modelOutput.analysis) ? modelOutput.analysis : {});
  const imageModel = isRecord(nestedAnalysis.imageModel) ? nestedAnalysis.imageModel : {};
  const structured = raw.predictions ?? imageModel.predictions ?? nestedAnalysis.findings;
  const predictions = normalizePredictionCollection(structured, raw.isDemo || raw.is_demo ? 'demo_fixture' : 'image_model');
  if (predictions.length) return predictions;

  const excluded = new Set([
    'age', 'success', 'status', 'error', 'temperature', 'systolicBP', 'diastolicBP',
    'heartRate', 'modelVersion', 'modelName', 'model_version', 'model_name',
    'derivedSymptoms', 'imaging', 'event_count', 'is_demo',
  ]);
  return Object.entries(raw)
    .filter(([label, value]) => !excluded.has(label) && asScore(value) !== null)
    .map(([label, value]) => ({
      label,
      confidence: asScore(value) as number,
      calibrated: false,
      scoreType: raw.isDemo || raw.is_demo ? 'demo_fixture_score' : 'heuristic_score',
      source: raw.isDemo || raw.is_demo ? 'demo_fixture' : 'clinical_heuristic',
    }));
}

export function normalizeAnalysisResult(
  input: AnalysisResult | Record<string, any>,
  context?: AssistanceContext,
): NormalizedAnalysisResult {
  const raw = isRecord(input) ? input : {};
  const modelOutput = isRecord(raw.model_output) ? raw.model_output : {};
  const nested = isRecord(raw.analysis) ? raw.analysis : (isRecord(modelOutput.analysis) ? modelOutput.analysis : {});
  const predictions = extractPredictions(raw).sort((a, b) => b.confidence - a.confidence);
  const heuristicBlock = isRecord(nested.clinicalHeuristics) ? nested.clinicalHeuristics : {};
  const clinicalHeuristicPredictions = normalizePredictionCollection(heuristicBlock.findings, 'clinical_heuristic');
  const localization = isRecord(raw.localization)
    ? raw.localization
    : (isRecord(modelOutput.localization)
      ? modelOutput.localization
      : (isRecord(nested.localization) ? nested.localization : {}));
  const evidence = isRecord(raw.evidence) ? raw.evidence : (isRecord(nested.evidence) ? nested.evidence : {});
  const quality = (raw.qualityStatus ?? raw.quality_result ?? nested.qualityStatus) as AnalysisQualityStatus | undefined;
  const modelName = String(raw.modelName ?? raw.model_name ?? modelOutput.modelName ?? nested.modelName ?? 'Chest X-ray pneumonia model');
  const modelVersion = String(raw.modelVersion ?? raw.model_version ?? modelOutput.modelVersion ?? nested.modelVersion ?? 'unspecified');
  const limitations = Array.from(new Set([
    ...DEFAULT_LIMITATIONS,
    ...(Array.isArray(raw.limitations) ? raw.limitations.filter((item): item is string => typeof item === 'string') : []),
    ...(Array.isArray(nested.limitations) ? nested.limitations.filter((item): item is string => typeof item === 'string') : []),
  ]));
  const localizationStatus =
    localization.status === 'available' && typeof localization.heatmapUrl === 'string'
      ? 'available'
      : 'unavailable';
  const rawAge = raw.age ?? modelOutput.age;
  const rawDerivedSymptoms = raw.derivedSymptoms ?? modelOutput.derivedSymptoms;
  const rawScore = typeof (raw.rawScore ?? modelOutput.rawScore) === 'number'
    ? (raw.rawScore ?? modelOutput.rawScore)
    : null;
  const calibration = (raw.calibration ?? modelOutput.calibration ?? null) as NormalizedAnalysisResult['calibration'];
  const uncertainty = (raw.uncertainty ?? modelOutput.uncertainty ?? null) as NormalizedAnalysisResult['uncertainty'];
  const abstention = (raw.abstention ?? modelOutput.abstention ?? null) as NormalizedAnalysisResult['abstention'];
  const stageTimingsMs = isRecord(raw.stageTimingsMs ?? modelOutput.timingsMs)
    ? (raw.stageTimingsMs ?? modelOutput.timingsMs)
    : undefined;
  const inferenceLatencyMs = typeof (raw.inferenceLatencyMs ?? modelOutput.totalLatencyMs) === 'number'
    ? (raw.inferenceLatencyMs ?? modelOutput.totalLatencyMs)
    : null;

  return {
    raw: {
      ...raw,
      analysisId: raw.analysisId ?? raw.id,
      humanReview: raw.humanReview ?? {
        status: raw.human_review_status ?? 'unreviewed',
        finalDecision: raw.final_decision ?? null,
      },
      audit: raw.audit ?? {
        eventCount: typeof raw.event_count === 'number' ? raw.event_count : (Array.isArray(raw.events) ? raw.events.length : undefined),
        events: Array.isArray(raw.events) ? raw.events : undefined,
      },
    },
    status: normalizeAnalysisStatus(raw.status),
    statusReason: typeof (raw.statusReason ?? raw.status_reason) === 'string' ? (raw.statusReason ?? raw.status_reason) : undefined,
    supportedInputStatus: typeof raw.supportedInputStatus === 'string' ? raw.supportedInputStatus : undefined,
    predictions,
    clinicalHeuristicPredictions,
    topPrediction: predictions[0] ?? null,
    rawScore,
    calibration,
    uncertainty,
    abstention,
    age: typeof rawAge === 'number' ? rawAge : undefined,
    derivedSymptoms: isRecord(rawDerivedSymptoms) ? rawDerivedSymptoms : undefined,
    assistanceContext: normalizeContext(context ?? raw.assistanceContext ?? raw.assistance_context),
    qualityStatus: quality ?? {
      status: 'not_evaluated',
      message: 'Scan quality was not evaluated by the backend.',
      reasons: ['No quality-screening result was returned.'],
    },
    localization: {
      status: localizationStatus,
      heatmapUrl: localizationStatus === 'available' ? localization.heatmapUrl : undefined,
      artifacts: isRecord(localization.artifacts) ? localization.artifacts : undefined,
      modelLayer: typeof localization.modelLayer === 'string' ? localization.modelLayer : undefined,
      modelVersion: typeof localization.modelVersion === 'string' ? localization.modelVersion : undefined,
      sanityCheck: isRecord(localization.sanityCheck) ? localization.sanityCheck : undefined,
      limitations: Array.isArray(localization.limitations) ? localization.limitations : undefined,
      regions: Array.isArray(localization.regions) ? localization.regions : undefined,
      source: localization.source === 'model' ? 'model' : 'unknown',
    },
    modelId: typeof (raw.modelId ?? modelOutput.modelId) === 'string' ? (raw.modelId ?? modelOutput.modelId) : undefined,
    modelName,
    modelVersion,
    preprocessingVersion: typeof (raw.preprocessingVersion ?? modelOutput.preprocessingVersion) === 'string'
      ? (raw.preprocessingVersion ?? modelOutput.preprocessingVersion)
      : undefined,
    inferenceLatencyMs,
    stageTimingsMs,
    limitations,
    evidence: {
      status:
        evidence.status === 'available'
          ? 'available'
          : evidence.status === 'insufficient_evidence'
            ? 'insufficient_evidence'
            : 'unavailable',
      citations: Array.isArray(evidence.citations) ? (evidence.citations.filter(isRecord) as EvidenceCitation[]) : [],
      message:
        typeof evidence.message === 'string'
          ? evidence.message
          : 'Evidence retrieval is unavailable; no traceable external evidence provider returned citations.',
    },
    adaptivePolicy: isRecord(raw.adaptivePolicy) ? (raw.adaptivePolicy as NormalizedAnalysisResult['adaptivePolicy']) : null,
    explanation: isRecord(raw.explanation) ? (raw.explanation as NormalizedAnalysisResult['explanation']) : null,
    guardrails: isRecord(raw.guardrails) ? (raw.guardrails as NormalizedAnalysisResult['guardrails']) : null,
    disagreementRecords: Array.isArray(raw.disagreementRecords) ? raw.disagreementRecords : [],
    sourceNotes: [
      'Predictions are shown as returned by the analysis service.',
      'Presentation context changes display detail only; it does not alter model output.',
    ],
    isDemo: raw.isDemo === true || raw.is_demo === true,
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
