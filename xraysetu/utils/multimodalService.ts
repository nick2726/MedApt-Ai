import { apiRequest } from './apiClient';
import { AnalysisResult, AssistanceContext, PatientVitals } from '@/types';
import { isDemoMode } from '@/lib/config';
import { createDemoAnalysisResult } from './demoAnalysis';

export async function transcribeSymptoms(audio: File | Blob, language?: string): Promise<{ transcript: string; symptoms: Record<string, boolean> }>{
  if (isDemoMode()) {
    return {
      transcript: 'Demo transcript: cough and fever reported.',
      symptoms: { has_cough: true, has_headache: false, can_smell: true },
    };
  }

  const form = new FormData();
  form.append('audio', audio, (audio as File)?.name || 'symptoms.webm');
  if (language) form.append('language', language);
  const res = await apiRequest<{ transcript: string; symptoms: Record<string, boolean> }>({
    endpoint: '/api/symptoms/transcribe',
    method: 'POST',
    body: form,
    formData: true,
    requiresAuth: true,
  });
  if (res.error) throw res.error;
  return res.data as any;
}

export async function multimodalDiagnose(params: { image?: File; vitals: PatientVitals; transcript?: string; assistanceContext: AssistanceContext }): Promise<AnalysisResult> {
  if (!params.image) throw new Error('An X-ray image is required for analysis.');
  if (isDemoMode()) return createDemoAnalysisResult(params.vitals, params.assistanceContext);

  const form = new FormData();
  form.append('image', params.image);
  form.append('assistanceContext', JSON.stringify(params.assistanceContext));
  if (params.transcript) form.append('transcript', params.transcript);

  const v = params.vitals;
  if (v.birthdate) form.append('birthdate', v.birthdate);
  if (v.gender) form.append('gender', v.gender);
  if (v.systolicBP) form.append('systolicBP', String(v.systolicBP));
  if (v.diastolicBP) form.append('diastolicBP', String(v.diastolicBP));
  if (v.temperature) form.append('temperature', String(v.temperature));
  if (v.heartRate) form.append('heartRate', String(v.heartRate));
  if (v.hasCough !== undefined) form.append('hasCough', String(v.hasCough));
  if (v.hasHeadaches !== undefined) form.append('hasHeadaches', String(v.hasHeadaches));
  if (v.canSmellTaste !== undefined) form.append('canSmellTaste', String(v.canSmellTaste));

  const res = await apiRequest<AnalysisResult>({
    endpoint: '/api/diagnosis/multimodal',
    method: 'POST',
    body: form,
    formData: true,
    requiresAuth: true,
    // Model loading and first-time TensorFlow initialization can exceed the
    // generic API timeout. Do not retry this expensive request automatically,
    // because retries would start duplicate inference jobs.
    timeout: 120000,
    retries: 0,
  });
  if (res.error) throw res.error;
  return res.data as AnalysisResult;
}


