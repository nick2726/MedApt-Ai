'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import ProtectedRoute from '@/components/ProtectedRoute';
import ImageUploader from '@/components/ui/ImageUploader';
import PatientVitalsForm from '@/components/ui/PatientVitalsForm';
import { XRayImage, PatientVitals, AssistanceContext, DEFAULT_ASSISTANCE_CONTEXT } from '@/types';
import AssistancePreferences from '@/components/ui/AssistancePreferences';
import { ArrowRight, ArrowLeft, Loader2, CheckCircle2, HelpCircle, Image as ImageIcon, Stethoscope, Upload, Mic } from 'lucide-react';
import VoiceRecorder from '@/components/ui/VoiceRecorder';
import { multimodalDiagnose } from '@/utils/multimodalService';
import { getUserFriendlyErrorMessage, isValidationError } from '@/utils/errorHandling';

export default function AnalyzePage() {
  const [image, setImage] = useState<XRayImage | null>(null);
  const [vitals, setVitals] = useState<PatientVitals | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [stepComplete, setStepComplete] = useState<{ [key: number]: boolean }>({
    1: false,
    2: false,
  });
  const [transcript, setTranscript] = useState<string>('');
  const [assistanceContext, setAssistanceContext] = useState<AssistanceContext>({ ...DEFAULT_ASSISTANCE_CONTEXT });
  const router = useRouter();

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem('assistanceContext');
      if (stored) setAssistanceContext({ ...DEFAULT_ASSISTANCE_CONTEXT, ...JSON.parse(stored) });
    } catch {
      setAssistanceContext({ ...DEFAULT_ASSISTANCE_CONTEXT });
    }
  }, []);

  const handleImageSelect = (uploadedImage: XRayImage | null) => {
    setImage(uploadedImage);
    setError(null);
    setStepComplete((prev) => ({ ...prev, 1: !!uploadedImage }));
  };

  const handleVitalsSubmit = (patientVitals: PatientVitals) => {
    setVitals(patientVitals);
    setError(null);
    setFieldErrors({});
    setStepComplete((prev) => ({ ...prev, 2: true }));
  };

  const goToNextStep = () => {
    if (currentStep < 4) {
      setCurrentStep(currentStep + 1);
    }
  };

  const goToPrevStep = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    }
  };

  const handleSubmitAnalysis = async () => {
    if (!image) {
      setError('Please upload an X-ray image first.');
      setCurrentStep(1);
      return;
    }
    if (!vitals) {
      setError('Please enter and save patient vitals first.');
      setCurrentStep(2);
      return;
    }

    setIsAnalyzing(true);
    setError(null);
    setFieldErrors({});

    try {
      const result = await multimodalDiagnose({
        image: image.file,
        vitals,
        transcript,
        assistanceContext,
      });
      sessionStorage.setItem('xrayResult', JSON.stringify(result));
      sessionStorage.setItem('assistanceContext', JSON.stringify(assistanceContext));
      sessionStorage.setItem('originalImageUrl', image.preview);
      sessionStorage.setItem('patientVitals', JSON.stringify(vitals));
      sessionStorage.setItem('voiceTranscript', transcript || '');
      const parsedResult = result as { data?: { analysisId?: string }; analysisId?: string };
      const createdId = parsedResult?.data?.analysisId || parsedResult?.analysisId;
      router.push(createdId ? `/dashboard/cases/${createdId}` : '/dashboard/cases/session');
    } catch (err) {
      if (isValidationError(err)) {
        setFieldErrors(err.fields);
        setError(getUserFriendlyErrorMessage(err));
      } else if (err instanceof Error) {
        setError(getUserFriendlyErrorMessage(err));
      } else {
        setError('Failed to analyze the data. Please try again.');
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const ProgressSteps = () => (
    <div className="flex items-center justify-center mb-8">
      {[1, 2, 3, 4].map((step) => (
        <div key={step} className="flex items-center">
          <div
            className={`flex items-center justify-center w-10 h-10 rounded-full border-2 transition-all duration-200 ${
              currentStep === step
                ? 'border-blue-600 bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:border-blue-500'
                : currentStep > step || stepComplete[step]
                ? 'border-green-500 bg-green-50 text-green-500 dark:bg-green-900/30 dark:border-green-400'
                : 'border-gray-300 text-gray-500 dark:border-gray-600'
            }`}
            onClick={() => {
              if (step < currentStep || (step === currentStep + 1 && stepComplete[currentStep])) {
                setCurrentStep(step);
              }
            }}
            style={{
              cursor:
                step < currentStep || (step === currentStep + 1 && stepComplete[currentStep])
                  ? 'pointer'
                  : 'default',
            }}
          >
            {currentStep > step || stepComplete[step] ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <span className="font-medium">{step}</span>
            )}
          </div>

          {step < 4 && (
            <div
              className={`w-20 h-1 mx-1 ${
                currentStep > step || (currentStep === step && stepComplete[step])
                  ? 'bg-green-500 dark:bg-green-400'
                  : 'bg-gray-300 dark:bg-gray-600'
              }`}
            ></div>
          )}
        </div>
      ))}
    </div>
  );

  const StepTitle = ({ step }: { step: number }) => {
    const titles = [
      'Upload X-Ray Image',
      'Enter Patient Vitals',
      'Symptoms (Optional Voice)',
      'Review and Submit',
    ];

    const icons = [
      <ImageIcon key="image" className="w-6 h-6 mr-2" />,
      <Stethoscope key="stethoscope" className="w-6 h-6 mr-2" />,
      <Mic key="mic" className="w-6 h-6 mr-2" />,
      <Upload key="upload" className="w-6 h-6 mr-2" />,
    ];

    return (
      <div className="flex items-center mb-4">
        {icons[step - 1]}
        <h2 className="text-2xl font-bold">{titles[step - 1]}</h2>
      </div>
    );
  };

  return (
    <ProtectedRoute>
      <div className="max-w-5xl mx-auto px-4 py-8">
        <div className="mb-6">
          <p className="eyebrow mb-1.5">Structured Scan Intake</p>
          <h1 className="text-2xl font-bold mb-1">Analyze Chest X-Ray</h1>
          <p className="text-sm muted-copy">
            Upload a frontal chest radiograph (PNG, JPEG, or uncompressed Part-10 DICOM preview) and vital signs for quality-gated research analysis.
          </p>
        </div>

        <ProgressSteps />

        <div className="mb-6">
          <AssistancePreferences value={assistanceContext} onChange={setAssistanceContext} />
        </div>

        <div className="surface-card p-6 mb-6">
          {currentStep === 1 && (
            <div className="animate-fadeIn">
              <StepTitle step={1} />
              <p className="text-gray-600 dark:text-gray-400 mb-6">
                Please upload a clear, high-quality chest X-ray image (PNG or JPEG). The system works best with frontal (PA/AP) views.
              </p>
              <ImageUploader
                onImageSelect={handleImageSelect}
                className="mb-6"
                maxSizeMB={10}
              />

              <div className="flex justify-between mt-8">
                <div></div>
                <button
                  type="button"
                  onClick={goToNextStep}
                  disabled={!stepComplete[1]}
                  className="flex items-center py-2 px-6 bg-blue-600 hover:bg-blue-700 text-white rounded-md shadow transition-colors disabled:bg-gray-400 disabled:cursor-not-allowed"
                >
                  Next Step
                  <ArrowRight className="ml-2 h-5 w-5" />
                </button>
              </div>
            </div>
          )}

          {currentStep === 2 && (
            <div className="animate-fadeIn">
              <StepTitle step={2} />
              <p className="text-gray-600 dark:text-gray-400 mb-6">
                Enter patient vital signs and symptoms, then save before proceeding to the next step.
              </p>
              <PatientVitalsForm
                onSubmit={handleVitalsSubmit}
                isSubmitting={isAnalyzing}
                initialValues={vitals}
              />

              <div className="flex justify-between mt-8">
                <button
                  type="button"
                  onClick={goToPrevStep}
                  className="flex items-center py-2 px-6 border border-gray-300 dark:border-gray-600 hover:border-gray-400 dark:hover:border-gray-500 rounded-md shadow-sm transition-colors"
                >
                  <ArrowLeft className="mr-2 h-5 w-5" />
                  Previous Step
                </button>

                <button
                  type="button"
                  onClick={goToNextStep}
                  disabled={!stepComplete[2]}
                  className="flex items-center py-2 px-6 bg-blue-600 hover:bg-blue-700 text-white rounded-md shadow transition-colors disabled:bg-gray-400 disabled:cursor-not-allowed"
                >
                  Next Step
                  <ArrowRight className="ml-2 h-5 w-5" />
                </button>
              </div>
            </div>
          )}

          {currentStep === 3 && (
            <div className="animate-fadeIn">
              <StepTitle step={3} />
              <p className="text-gray-600 dark:text-gray-400 mb-6">
                Record a short voice note describing symptoms like cough, fever, or breathlessness (optional).
              </p>
              <VoiceRecorder
                onTranscribed={(text) => {
                  setTranscript(text);
                  setStepComplete((prev) => ({ ...prev, 3: true }));
                }}
                onError={(m) => setError(m)}
                className="mb-6"
              />
              {error && (
                <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-md mb-6" role="alert">
                  <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
                </div>
              )}
              <div className="flex justify-between mt-8">
                <button
                  type="button"
                  onClick={goToPrevStep}
                  className="flex items-center py-2 px-6 border border-gray-300 dark:border-gray-600 hover:border-gray-400 dark:hover:border-gray-500 rounded-md shadow-sm transition-colors"
                >
                  <ArrowLeft className="mr-2 h-5 w-5" />
                  Previous Step
                </button>
                <button
                  type="button"
                  onClick={goToNextStep}
                  className="flex items-center py-2 px-6 bg-blue-600 hover:bg-blue-700 text-white rounded-md shadow transition-colors"
                >
                  Next Step
                  <ArrowRight className="ml-2 h-5 w-5" />
                </button>
              </div>
            </div>
          )}

          {currentStep === 4 && (
            <div className="animate-fadeIn">
              <StepTitle step={4} />

              <div className="grid md:grid-cols-2 gap-6 mb-8">
                <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-4">
                  <h3 className="text-lg font-semibold mb-3 flex items-center">
                    <ImageIcon className="w-5 h-5 mr-2" />X-ray Image
                  </h3>

                  {image ? (
                    <div className="rounded-lg overflow-hidden border border-gray-300 dark:border-gray-700 aspect-square">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={image.preview}
                        alt="X-ray preview"
                        className="w-full h-full object-contain"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center justify-center h-40 bg-gray-100 dark:bg-gray-700 rounded-lg">
                      <p className="text-gray-500 dark:text-gray-400">No image uploaded</p>
                    </div>
                  )}
                </div>

                <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-4">
                  <h3 className="text-lg font-semibold mb-3 flex items-center">
                    <Stethoscope className="w-5 h-5 mr-2" />Patient Vitals
                  </h3>

                  {vitals ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="bg-gray-50 dark:bg-gray-700/50 p-2 rounded">
                          <span className="text-gray-500 dark:text-gray-400 text-sm">Temperature</span>
                          <p className="font-medium">{vitals.temperature}°C</p>
                        </div>
                        <div className="bg-gray-50 dark:bg-gray-700/50 p-2 rounded">
                          <span className="text-gray-500 dark:text-gray-400 text-sm">Heart Rate</span>
                          <p className="font-medium">{vitals.heartRate} bpm</p>
                        </div>
                      </div>

                      <div className="bg-gray-50 dark:bg-gray-700/50 p-2 rounded">
                        <span className="text-gray-500 dark:text-gray-400 text-sm">Blood Pressure</span>
                        <p className="font-medium">{vitals.systolicBP}/{vitals.diastolicBP} mmHg</p>
                      </div>

                      <div className="bg-gray-50 dark:bg-gray-700/50 p-2 rounded">
                        <span className="text-gray-500 dark:text-gray-400 text-sm">Demographics</span>
                        <p className="font-medium">
                          {vitals.gender.charAt(0).toUpperCase() + vitals.gender.slice(1)}
                          {vitals.birthdate ? `, ${calculateAge(vitals.birthdate)} years` : ''}
                        </p>
                      </div>

                      <div className="bg-gray-50 dark:bg-gray-700/50 p-2 rounded">
                        <span className="text-gray-500 dark:text-gray-400 text-sm">Symptoms</span>
                        <p>
                          {[
                            vitals.hasCough ? 'Cough' : null,
                            vitals.hasHeadaches ? 'Headache' : null,
                            !vitals.canSmellTaste ? 'Loss of smell/taste' : null,
                          ]
                            .filter(Boolean)
                            .join(', ') || 'None reported'}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-center h-40 bg-gray-100 dark:bg-gray-700 rounded-lg">
                      <p className="text-gray-500 dark:text-gray-400">No vitals entered</p>
                    </div>
                  )}
                </div>

                <div className="md:col-span-2 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
                  <h3 className="text-lg font-semibold mb-3 flex items-center">
                    <Mic className="w-5 h-5 mr-2" />Symptoms Voice Transcript
                  </h3>
                  <div className="text-sm whitespace-pre-wrap min-h-[48px]">
                    {transcript || 'No voice transcript provided.'}
                  </div>
                </div>
              </div>

              {error && (
                <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-md mb-6" role="alert">
                  <p className="text-sm font-medium text-red-600 dark:text-red-300">{error}</p>
                  {Object.keys(fieldErrors).length > 0 && (
                    <ul className="mt-2 list-disc list-inside text-xs text-red-500 dark:text-red-300 space-y-1">
                      {Object.entries(fieldErrors).map(([field, msg]) => (
                        <li key={field}>
                          <strong>{field}:</strong> {msg}
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-3 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => setCurrentStep(2)}
                      className="text-xs font-semibold underline text-red-700 dark:text-red-200"
                    >
                      Edit patient vitals
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(1)}
                      className="text-xs font-semibold underline text-red-700 dark:text-red-200"
                    >
                      Change X-ray image
                    </button>
                  </div>
                </div>
              )}

              {isAnalyzing && (
                <div className="mb-6 rounded-xl border border-sky-700/70 bg-sky-950/25 p-4 text-xs space-y-2" role="status" aria-live="polite">
                  <div className="flex items-center gap-2 font-semibold text-sky-200">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Processing unified 12-stage backend pipeline (indeterminate progress — awaiting server response)
                  </div>
                  <p className="text-sky-100/80">
                    Stages executed synchronously on the server: File validation → ScanQualityGuardian screening → Checksum-verified CNN inference → MC Dropout uncertainty &amp; abstention → Attribution overlays → RAG evidence grounding &amp; audit logging.
                  </p>
                </div>
              )}

              <div className="flex justify-between">
                <button
                  type="button"
                  onClick={goToPrevStep}
                  disabled={isAnalyzing}
                  className="secondary-action px-5 py-2 disabled:opacity-50"
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Previous Step
                </button>

                <button
                  type="button"
                  onClick={() => void handleSubmitAnalysis()}
                  disabled={isAnalyzing || !image || !vitals}
                  className="primary-action px-6 py-2.5"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="animate-spin -ml-1 mr-2 h-4 w-4" />
                      Analyzing…
                    </>
                  ) : error ? (
                    <>
                      Retry Analysis
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </>
                  ) : (
                    <>
                      Analyze &amp; Submit
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="surface-elevated p-5">
          <div className="flex items-start gap-3">
            <HelpCircle className="h-5 w-5 text-sky-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-semibold text-sm mb-1.5">Intake Requirements &amp; Unsuitable Scan Handling</h3>
              <ul className="space-y-1 muted-copy text-xs">
                <li>• Accepted inputs: PNG, JPEG, or uncompressed Explicit-VR Little Endian Part-10 DICOM (converted locally without PHI).</li>
                <li>• Corrupted files, color photographs, &lt;128px dimensions, or extreme under/overexposure are blocked by ScanQualityGuardian before inference.</li>
                <li>• The bundled 150×150 classifier outputs uncalibrated research screening scores requiring human review.</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </ProtectedRoute>
  );
}

function calculateAge(birthdate: string): number {
  const parts = birthdate.split('-').map(Number);
  const birthDate = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date(birthdate);
  if (isNaN(birthDate.getTime())) return 0;
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const month = today.getMonth() - birthDate.getMonth();

  if (month < 0 || (month === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }

  return Math.max(0, age);
}
