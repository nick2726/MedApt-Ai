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
export type AssistanceMode = 'quick' | 'evidence' | 'explain';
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
  assistanceMode: 'quick',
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
  title?: string;
  label?: string;
  source?: string;
  url?: string;
  finding?: string;
  findingLabel?: string;
  relation?: EvidenceRelation;
  summary?: string;
  [key: string]: string | undefined;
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

export interface NormalizedAnalysisResult {
  raw: Record<string, any>;
  status: AnalysisStatus;
  statusReason?: string;
  predictions: Prediction[];
  clinicalHeuristicPredictions: Prediction[];
  topPrediction: Prediction | null;
  age?: number;
  derivedSymptoms?: Record<string, boolean>;
  assistanceContext: AssistanceContext;
  qualityStatus: AnalysisQualityStatus;
  localization: {
    status: 'available' | 'unavailable';
    heatmapUrl?: string;
    regions?: HeatmapRegion[];
    source?: 'model' | 'unknown';
  };
  modelName: string;
  modelVersion: string;
  limitations: string[];
  evidence: {
    status: 'available' | 'unavailable';
    citations: EvidenceCitation[];
    message?: string;
  };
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

