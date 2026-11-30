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
    citations: Array<Record<string, string>>;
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

