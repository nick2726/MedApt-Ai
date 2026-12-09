// Authentication types
export interface AuthState {
  isAuthenticatedUser: boolean;
  user: UserProfile | null;
  error: string | null;
  // Live authentication is held in HttpOnly cookies, not in this state object.
}

export interface User { 
  id: string;
  username: string;
  email: string;
  name: string;
  bio?: string | null;
  birth_date?: string | null;
}

export interface UserProfile {
  username: string;
  name?: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  bio?: string;
  birth_date?: string | null;
  profile_picture?: string | null;
  role?: string;
}

// Login/Register request and response types
export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  message: string;
  authMode: 'httpOnly_cookie';
  user: UserProfile;
}

export interface SignupRequest {
  username: string;
  email: string;
  password: string;
}

export interface SignupResponse {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  bio: string;
  birth_date: string | null;
  profile_picture: string | null;
}

// X-ray analysis types
export interface XRayImage {
  file: File;
  preview: string;
}

export type ClinicalSetting = 'emergency' | 'outpatient' | 'inpatient' | 'teaching' | 'research' | 'other';
export type ClinicalTask = 'triage' | 'diagnostic_review' | 'follow_up' | 'teaching' | 'second_opinion' | 'other';
export type Urgency = 'routine' | 'urgent' | 'stat';
export type AssistanceMode =
  | 'focused_review'
  | 'detailed_review'
  | 'teaching'
  | 'specialist_review'
  | 'quick'
  | 'evidence'
  | 'explain';
export type ExplanationDepth = 'brief' | 'standard' | 'detailed';
export type EvidenceLevel = 'summary' | 'references' | 'full';

export interface AssistanceContext {
  clinicalSetting: ClinicalSetting;
  clinicalTask: ClinicalTask;
  urgency: Urgency;
  assistanceMode: AssistanceMode;
  explanationDepth: ExplanationDepth;
  evidenceLevel: EvidenceLevel;
}

export const DEFAULT_ASSISTANCE_CONTEXT: AssistanceContext = {
  clinicalSetting: 'outpatient',
  clinicalTask: 'diagnostic_review',
  urgency: 'routine',
  assistanceMode: 'focused_review',
  explanationDepth: 'standard',
  evidenceLevel: 'summary',
};

export interface Prediction {
  label: string;
  confidence: number;
  calibrated?: boolean;
  scoreType?: 'calibrated_probability' | 'uncalibrated_model_score' | 'heuristic_score' | 'demo_fixture_score' | 'unknown';
  source?: 'image_model' | 'clinical_heuristic' | 'demo_fixture' | 'unknown';
}

export type EvidenceRelation = 'supports' | 'contradicts' | 'neutral' | 'unknown';

export interface EvidenceCitation {
  id?: string;
  evidenceId?: string;
  title?: string;
  documentTitle?: string;
  publishingOrganization?: string;
  relevantPassage?: string;
  label?: string;
  source?: string;
  url?: string;
  sourceUrl?: string;
  doi?: string;
  publicationDate?: string | null;
  sectionReference?: string;
  sourceVersion?: string;
  trustTier?: string;
  applicabilityLimitations?: string;
  retrievalScore?: number;
  rerankScore?: number;
  isStale?: boolean;
  finding?: string;
  findingLabel?: string;
  relation?: EvidenceRelation;
  summary?: string;
}

export interface AdaptivePolicyInfo {
  policyVersion: string;
  assistanceMode: 'focused_review' | 'detailed_review' | 'teaching' | 'specialist_review';
  presentation: {
    informationDensity: string;
    explanationDepth: string;
    presentationOrder: string[];
    terminologyComplexity: string;
    evidenceVisibility: string;
    maxEvidenceItems: number;
    reviewInterfaceFocus: string;
  };
  invariants: {
    rawScore: number | null;
    abstained: boolean;
    policyState: string;
    uncertaintyLevel?: string | null;
    qualityStatus?: string | null;
    criticalWarnings: string[];
    humanReviewRequired: boolean;
    clinicianCompetenceInferred: boolean;
  };
  sections: Record<string, any>;
}

export interface StructuredExplanationInfo {
  explanationVersion: string;
  provider: string;
  llmStatus: 'available' | 'fallback_unavailable';
  assistanceMode: string;
  modelFindings: string;
  contextAwareExplanation: string;
  supportingEvidenceIds: string[];
  modelLimitations: string[];
  uncertaintyInformation: string;
  outstandingReviewRequirements: string[];
  unsupportedOrUnansweredQuestions: string[];
  tokenUsage?: { promptTokens: number; completionTokens: number; totalTokens: number };
  latencyMs?: number;
}

export interface GuardrailsInfo {
  input?: { passed: boolean; state: string; reason?: string };
  retrieval?: { passed: boolean; state: string; rejectedReasons?: string[] };
  output?: { passed: boolean; state: string; reasons?: string[]; operationalNotices?: string[] };
}

export interface DisagreementRecordInfo {
  id: string;
  version: number;
  clinician_username?: string;
  original_model_snapshot: Record<string, any>;
  clinician_assessment: string;
  clinician_observation: string;
  disagreement_reasons: string[];
  supporting_evidence_ids: string[];
  escalated_for_review: boolean;
  created_at: string;
}

export interface EvidenceConflictAssessment {
  id: string;
  findingLabel: string;
  status: 'conflict' | 'support' | 'not_assessable';
  summary: string;
  sources: string[];
  citations: EvidenceCitation[];
}

export type IntegrationComponentStatus = 'configured' | 'unavailable' | 'disabled' | 'misconfigured';

export interface IntegrationStatusResponse {
  status: 'ok';
  integrations: {
    rag: {
      enabled: boolean;
      status: IntegrationComponentStatus;
      issues: string[];
      providerConfigured: boolean;
      modelConfigured: boolean;
      embeddingConfigured: boolean;
      corpusConfigured: boolean;
      vectorStoreConfigured: boolean;
      limits: {
        maxRetrievedChunks: number;
        minRetrievalScore: number;
        maxGeneratedTokens: number;
        requestTimeoutSeconds: number;
      };
    };
    mcp: {
      enabled: boolean;
      status: IntegrationComponentStatus;
      issues: string[];
      serverConfigured: boolean;
      credentialsConfigured: boolean;
      requestTimeoutSeconds: number;
    };
    security: {
      serverSideSecrets: boolean;
      allowedOriginsConfigured: boolean;
      auditMode: string;
      auditStatus: IntegrationComponentStatus;
    };
  };
}

export interface ReviewQueueTimelineEvent {
  eventType: string;
  createdAt: string;
}

export interface ReviewQueueItem {
  id: string;
  created_at: string;
  completed_at?: string | null;
  status: AnalysisStatus;
  status_reason: string;
  is_demo: boolean;
  human_review_status: string;
  owner_username: string;
  assigned_to_username?: string | null;
  assigned_department: string;
  priority: 'routine' | 'urgent' | 'stat';
  due_at?: string | null;
  assignment_status: 'unassigned' | 'assigned' | 'in_progress' | 'completed';
  review_rationale: string;
  review_agreement: 'not_recorded' | 'agree' | 'disagree' | 'uncertain';
  correction_reason: string;
  follow_up_required?: boolean | null;
  model_name: string;
  model_version: string;
  quality_status: 'passed' | 'needs_review' | 'failed' | 'not_evaluated';
  clinical_setting?: string | null;
  urgency?: Urgency | null;
  event_count: number;
  timeline: ReviewQueueTimelineEvent[];
}

export interface ReviewQueueResponse {
  count: number;
  limit: number;
  offset: number;
  results: ReviewQueueItem[];
}

export interface AnalysisQualityStatus {
  status: 'passed' | 'needs_review' | 'failed' | 'not_evaluated';
  message: string;
  reasons?: string[];
  metrics?: Record<string, number | null>;
  checks?: Record<string, string | boolean | null>;
}

export type AnalysisStatus = 'complete' | 'needs_review' | 'quality_failed' | 'indeterminate' | 'invalid_input' | 'unavailable' | 'error' | 'finalized';

export interface CalibrationInfo {
  status: 'calibrated' | 'unavailable';
  method: string;
  calibratedProbability: number | null;
  rawScore?: number;
  artifactId?: string | null;
  message: string;
}

export interface UncertaintyInfo {
  method: string;
  mcDropoutSupported: boolean;
  mcSamples: number;
  meanScore: number;
  epistemicStd: number | null;
  predictiveEntropy: number;
  expectedEntropy: number | null;
  mutualInformation: number | null;
  decisionBoundaryMargin: number;
  uncertaintyLevel: 'low' | 'moderate' | 'high';
  latencyMs?: number;
}

export interface AbstentionInfo {
  abstained: boolean;
  policyState: string;
  reasons: string[];
  humanReviewRequired: boolean;
  recommendedAction: string;
}

export interface AttributionArtifact {
  label: string;
  description?: string;
  heatmapUrl: string;
}

export interface NormalizedAnalysisResult {
  raw: Record<string, any>;
  status: AnalysisStatus;
  statusReason?: string;
  supportedInputStatus?: string;
  predictions: Prediction[];
  clinicalHeuristicPredictions: Prediction[];
  topPrediction: Prediction | null;
  rawScore?: number | null;
  calibration?: CalibrationInfo | null;
  uncertainty?: UncertaintyInfo | null;
  abstention?: AbstentionInfo | null;
  age?: number;
  derivedSymptoms?: Record<string, boolean>;
  assistanceContext: AssistanceContext;
  qualityStatus: AnalysisQualityStatus;
  localization: {
    status: 'available' | 'unavailable';
    heatmapUrl?: string;
    artifacts?: Record<string, AttributionArtifact>;
    modelLayer?: string;
    modelVersion?: string;
    sanityCheck?: {
      passed?: boolean;
      nonTrivialSignal?: boolean;
      top10Concentration?: number;
      methodAgreementCosine?: number | null;
    };
    limitations?: string[];
    regions?: HeatmapRegion[];
    source?: 'model' | 'unknown';
  };
  modelId?: string;
  modelName: string;
  modelVersion: string;
  preprocessingVersion?: string;
  inferenceLatencyMs?: number | null;
  stageTimingsMs?: Record<string, number>;
  limitations: string[];
  evidence: {
    status: 'available' | 'unavailable' | 'insufficient_evidence';
    citations: EvidenceCitation[];
    message?: string;
  };
  adaptivePolicy?: AdaptivePolicyInfo | null;
  explanation?: StructuredExplanationInfo | null;
  guardrails?: GuardrailsInfo | null;
  disagreementRecords?: DisagreementRecordInfo[];
  sourceNotes: string[];
  isDemo: boolean;
  demoNotice?: string;
}

export interface AnalysisResultData {
  topPrediction: Prediction;
  predictions: Prediction[];
  heatmapUrl: string;
  severity: "Low" | "Moderate" | "High";
  diagnosisWithVitals?: string;
  treatmentSuggestions?: string[];
}

export interface HeatmapRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
}

export interface AnalysisResult {
  topPrediction?: Prediction;
  predictions?: Prediction[];
  heatmapUrl?: string;
  regions?: HeatmapRegion[];
  severity?: string;
  diagnosisWithVitals?: string;
  treatmentSuggestions?: string[];
  vitals?: {
    temperature: number;
    systolicBP: number;
    diastolicBP: number;
    heartRate: number;
    birthdate?: string;
    gender?: string;
    hasCough: boolean;
    hasHeadaches: boolean;
    canSmellTaste: boolean;
  };
  analysis?: {
    findings?: Prediction[];
    rawModelOutput?: Record<string, unknown>;
    modelName?: string;
    modelVersion?: string;
    limitations?: string[];
    qualityStatus?: AnalysisQualityStatus;
    localization?: {
      status?: 'available' | 'unavailable';
      source?: 'model' | 'unknown';
      heatmapUrl?: string;
      regions?: HeatmapRegion[];
    };
  };
  assistanceContext?: AssistanceContext;
  presentation?: Record<string, unknown>;
  derivedSymptoms?: Record<string, boolean>;
  imaging?: Record<string, unknown>;
  age?: number;
  isDemo?: boolean;
  demoNotice?: string;
  status?: AnalysisStatus | string;
  modelName?: string;
  modelVersion?: string;
  qualityStatus?: AnalysisQualityStatus;
  limitations?: string[];
  success?: boolean;
  error?: string;
  [key: string]: any;
}

// Enhanced diagnosis with vitals
export interface FinalDiagnosisResult {
  topPrediction: Prediction;
  predictions?: Prediction[];
  heatmapUrl?: string;
  severity: "Low" | "Moderate" | "High";
  diagnosisWithVitals: string;
  treatmentSuggestions: string[];
  vitals?: {
    temperature: number;
    systolicBP: number;
    diastolicBP: number;
    heartRate: number;
    birthdate?: string;
    gender?: string;
    hasCough: boolean;
    hasHeadaches: boolean;
    canSmellTaste: boolean;
    bloodPressureSystolic?: number;
    bloodPressureDiastolic?: number;
    hasHeadache?: boolean;
  };
  success?: boolean;
  error?: string;
}

// Patient vitals types
export interface PatientVitals {
  temperature: number;  // in Celsius
  systolicBP: number;   // mmHg
  diastolicBP: number;  // mmHg
  heartRate: number;    // bpm
  birthdate: string;    // YYYY-MM-DD format
  gender: string;       // 'male', 'female'
  hasCough: boolean;
  hasHeadaches: boolean;
  canSmellTaste: boolean;
}

export interface TreatmentSuggestion {
  type: string;
  description: string;
}

// API response types
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface PredictionResponse {
  top_prediction: {
    label: string;
    confidence: number;
  };
  predictions: {
    label: string;
    confidence: number;
  }[];
  heatmap?: string; // base64 encoded image
}

