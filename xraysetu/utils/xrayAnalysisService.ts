import { AnalysisResult, AssistanceContext, DEFAULT_ASSISTANCE_CONTEXT, PatientVitals } from '../types';
import { apiRequest } from './apiClient';
import { isDemoMode } from '@/lib/config';
import { createDemoAnalysisResult } from './demoAnalysis';

/**
 * Analyzes an X-ray image and patient vitals by sending them to the backend API
 * Falls back to mock data generation when backend is unavailable
 */
export async function analyzeXray(image?: File, vitals?: PatientVitals, assistanceContext: AssistanceContext = DEFAULT_ASSISTANCE_CONTEXT): Promise<AnalysisResult> {
  try {
    if (!image || !vitals) {
      throw new Error('Both image and vitals are required');
    }

    // Check if we're in demo mode (backend unavailable)
    const usingDemoMode = await isDemoMode();
    
    if (usingDemoMode) {
      // Generate mock analysis result
      console.log('[X-ray Service] Using mock analysis data (demo mode)');
      
      // Add a delay to simulate processing time
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      // Return mock data
      return createDemoAnalysisResult(vitals, assistanceContext);
    }
    
    // If not in demo mode, proceed with real API call
    const formData = new FormData();
    formData.append('image', image);
    formData.append('assistanceContext', JSON.stringify(assistanceContext));

    // Add individual vitals fields as expected by backend
    if (vitals.birthdate) formData.append('birthdate', vitals.birthdate);
    if (vitals.gender) formData.append('gender', vitals.gender);
    if (vitals.systolicBP) formData.append('systolicBP', vitals.systolicBP.toString());
    if (vitals.diastolicBP) formData.append('diastolicBP', vitals.diastolicBP.toString());
    if (vitals.temperature) formData.append('temperature', vitals.temperature.toString());
    if (vitals.heartRate) formData.append('heartRate', vitals.heartRate.toString());
    if (vitals.hasCough !== undefined) formData.append('hasCough', vitals.hasCough.toString());
    if (vitals.hasHeadaches !== undefined) formData.append('hasHeadaches', vitals.hasHeadaches.toString());
    if (vitals.canSmellTaste !== undefined) formData.append('canSmellTaste', vitals.canSmellTaste.toString());

    const response = await apiRequest<AnalysisResult>({
      endpoint: '/api/upload-scan',
      method: 'POST',
      body: formData,
      formData: true,
      requiresAuth: true
    });

    if (response.error) {
      throw response.error;
    }

    return response.data as AnalysisResult;
  } catch (error) {
    console.error("[X-ray Service] Error analyzing data:", error);
    
    // Live failures must remain visible; never replace them with fabricated clinical output.
    throw error instanceof Error ? error : new Error('Live analysis failed.');
  }
}

export const analyzeAndSubmit = analyzeXray;