import { AnalysisResult, AssistanceContext, DEFAULT_ASSISTANCE_CONTEXT, PatientVitals, User } from '@/types';

/** Session-only user store used by the explicit demo authentication flow. */
const dynamicUsers: Record<string, User> = {};

export const isDemoModeSync = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    return sessionStorage.getItem('backendAvailable') !== 'true';
  } catch {
    return true;
  }
};

export const mockLogin = async (username: string, password: string): Promise<User | null> => {
  await new Promise((resolve) => setTimeout(resolve, 300));
  if (!username || !password) return null;
  const key = username.toLowerCase();
  if (dynamicUsers[key]) return dynamicUsers[key];
  const user = { id: `mock-id-${Date.now()}`, username, email: username.includes('@') ? username : `${username}@example.com`, name: username.charAt(0).toUpperCase() + username.slice(1) };
  dynamicUsers[key] = user;
  return user;
};

export const mockRegister = async (username: string, email: string, password: string): Promise<User | null> => {
  await new Promise((resolve) => setTimeout(resolve, 300));
  if (!username || !email || !password) return null;
  const key = username.toLowerCase();
  if (dynamicUsers[key]) throw new Error('A user with that username already exists.');
  const user = { id: `mock-id-${Date.now()}`, username, email, name: username.charAt(0).toUpperCase() + username.slice(1) };
  dynamicUsers[key] = user;
  return user;
};

/**
 * Backward-compatible deterministic fixture. It intentionally contains no
 * heatmap, patient-looking random values, or claim that an image was analysed.
 */
export const generateMockAnalysisResult = (
  patientVitals?: PatientVitals,
  assistanceContext: AssistanceContext = DEFAULT_ASSISTANCE_CONTEXT,
): AnalysisResult => ({
  isDemo: true,
  demoNotice: 'Demo fixture only: this is not an analysis of an uploaded image and must not be used for patient care.',
  assistanceContext,
  predictions: [{
    label: patientVitals?.hasCough ? 'Pneumonia signal' : 'No supported pneumonia signal',
    confidence: patientVitals?.hasCough ? 0.78 : 0.18,
    calibrated: false,
    scoreType: 'demo_fixture_score',
    source: 'demo_fixture',
  }],
  qualityStatus: { status: 'not_evaluated', message: 'Scan quality was not evaluated in demo mode.' },
  localization: { status: 'unavailable', source: 'unknown' },
  modelName: 'Demo fixture',
  modelVersion: 'demo-1',
  limitations: [
    'Synthetic fixture content is not derived from the uploaded image.',
    'Scores are illustrative and not calibrated probabilities.',
    'No localization or clinical recommendation is provided in demo mode.',
  ],
});
