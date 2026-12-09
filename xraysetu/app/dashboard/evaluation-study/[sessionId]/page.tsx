'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, BookOpen, CheckCircle2, Clock, Send, ShieldAlert, Sliders } from 'lucide-react';
import ProtectedRoute from '@/components/ProtectedRoute';
import { ClinicalAlert, SkeletonBlock, StatusBadge } from '@/components/ui/DesignPrimitives';
import { apiRequest } from '@/utils/apiClient';

interface CitationItem {
  evidenceId: string;
  documentTitle: string;
  publishingOrganization?: string;
  relevantPassage: string;
  sectionReference?: string;
  rerankScore?: number;
}

interface SessionDetail {
  id: string;
  experimentId: string;
  experimentTitle: string;
  protocolVersion: string;
  condition: string;
  sequenceIndex: number;
  status: string;
  allowedFeatures: {
    showAi: boolean;
    showGradCam: boolean;
    showAdaptive: boolean;
    showRag: boolean;
    showCopilot: boolean;
  };
  case: {
    id: string;
    caseIdentifier: string;
    imageAssetKey: string;
    clinicalSummary: string;
    vitalsSnapshot: Record<string, unknown>;
  };
  aiPayload: {
    modelName?: string;
    modelVersion?: string;
    status?: string;
    rawScore?: number | null;
    uncertainty?: { uncertaintyLevel?: string; predictiveEntropy?: number; epistemicStd?: number; decisionBoundaryMargin?: number } | null;
    abstention?: { abstained?: boolean; policyState?: string; reasons?: string[] } | null;
    calibration?: { status?: string; message?: string } | null;
    qualityResult?: { status?: string; decisionState?: string; message?: string } | null;
    localization?: { status?: string; overlayImageDataUrl?: string; limitations?: string[] } | null;
    adaptivePolicy?: { assistanceMode?: string; presentation?: Record<string, unknown>; sections?: Record<string, unknown> } | null;
    staticSummary?: { format?: string; notice?: string; warnings?: string[] } | null;
    evidence?: { citations?: CitationItem[] } | null;
    limitations?: string[];
  } | null;
  timing: {
    firstDecisionMs: number | null;
    evidenceInspectionMs: number;
    totalReviewMs: number;
    interactionCount: number;
  };
  observation: {
    submittedFinding: string;
    confidence: number;
    decisionAction: string;
    disagreementReason: string;
    reviewLimitations: string;
  } | null;
  usabilityFeedback: Record<string, unknown>;
}

const SUS_ITEMS = [
  'I think I would like to use this review interface frequently.',
  'I found the interface unnecessarily complex.',
  'I thought the interface was easy to use.',
  'I would need technical support to use this interface.',
  'The various review functions were well integrated.',
  'There was too much inconsistency in this interface.',
  'Most clinicians would learn to use this interface quickly.',
  'I found the interface cumbersome to use.',
  'I felt confident interpreting what the interface showed.',
  'I needed to learn many details before getting started.',
];

const ASSISTANCE_MODES = [
  { id: 'focused_review', label: 'Focused Review (Triage)' },
  { id: 'detailed_review', label: 'Detailed Review' },
  { id: 'teaching', label: 'Teaching Mode' },
  { id: 'specialist_review', label: 'Specialist Audit' },
];

function SessionWorkspaceContent() {
  const params = useParams<{ sessionId: string }>();
  const sessionId = params?.sessionId || '';

  const [session, setSession] = useState<SessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitMsg, setSubmitMsg] = useState<string | null>(null);

  // Adaptive / Copilot state
  const [activeMode, setActiveMode] = useState('focused_review');
  const [adaptedPolicy, setAdaptedPolicy] = useState<Record<string, unknown> | null>(null);
  const [adaptedCitations, setAdaptedCitations] = useState<CitationItem[]>([]);
  const [copilotQuestion, setCopilotQuestion] = useState('');
  const [copilotAnswer, setCopilotAnswer] = useState<{
    blocked: boolean;
    explanation?: { modelFindings?: string; contextAwareExplanation?: string; supportingEvidenceIds?: string[] };
    citations?: CitationItem[];
    guardrail?: { state?: string; reasons?: string[] };
  } | null>(null);
  const [copilotBusy, setCopilotBusy] = useState(false);

  // Decision & Usability state
  const [finding, setFinding] = useState<'positive' | 'negative' | 'indeterminate'>('indeterminate');
  const [action, setAction] = useState<'independent' | 'accept' | 'override_reject' | 'correct' | 'abstain_escalate'>('independent');
  const [confidence, setConfidence] = useState(0.75);
  const [disagreementReason, setDisagreementReason] = useState('');
  const [reviewLimitations, setReviewLimitations] = useState('');
  const [showSurvey, setShowSurvey] = useState(false);
  const [susResponses, setSusResponses] = useState<number[]>([4, 2, 4, 2, 4, 2, 4, 2, 4, 2]);
  const [mentalDemand, setMentalDemand] = useState(3);
  const [effort, setEffort] = useState(3);
  const [perceivedTrust, setPerceivedTrust] = useState(3);
  const [clarityOfFindings, setClarityOfFindings] = useState(4);
  const [submitting, setSubmitting] = useState(false);

  // Timing refs (populated cleanly post-mount for hydration safety)
  const openedAtRef = useRef<number | null>(null);
  const firstDecisionMsRef = useRef<number | null>(null);
  const evidenceMsRef = useRef<number>(0);

  const loadSession = useCallback(async () => {
    if (!sessionId) return;
    setLoading(true);
    setError(null);
    const res = await apiRequest<SessionDetail>({
      endpoint: `/api/research/sessions/${sessionId}`,
      method: 'GET',
      requiresAuth: true,
    });
    setLoading(false);
    if (res.error || !res.data) {
      setError(res.error?.message || 'Unable to load evaluation session.');
      return;
    }
    setSession(res.data);
    openedAtRef.current = performance.now();
    if (res.data.aiPayload?.evidence?.citations) {
      setAdaptedCitations(res.data.aiPayload.evidence.citations);
    }
    if (res.data.observation) {
      setFinding(res.data.observation.submittedFinding as typeof finding);
      setAction(res.data.observation.decisionAction as typeof action);
      setConfidence(res.data.observation.confidence);
      setDisagreementReason(res.data.observation.disagreementReason);
      setReviewLimitations(res.data.observation.reviewLimitations);
    }
  }, [sessionId]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const markDecisionTiming = () => {
    if (firstDecisionMsRef.current === null && openedAtRef.current !== null) {
      firstDecisionMsRef.current = Math.round(performance.now() - openedAtRef.current);
    }
  };

  const handleModeSwitch = async (mode: string) => {
    if (!session) return;
    setActiveMode(mode);
    const t0 = performance.now();
    const res = await apiRequest<{
      policy: Record<string, unknown>;
      evidence?: { citations?: CitationItem[] };
    }>({
      endpoint: `/api/research/sessions/${session.id}/adapt-mode`,
      method: 'POST',
      body: { assistanceContext: { assistanceMode: mode } },
      requiresAuth: true,
    });
    evidenceMsRef.current += Math.round(performance.now() - t0);
    if (res.data?.policy) {
      setAdaptedPolicy(res.data.policy);
      if (res.data.evidence?.citations) {
        setAdaptedCitations(res.data.evidence.citations);
      }
    }
  };

  const handleAskCopilot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !copilotQuestion.trim()) return;
    setCopilotBusy(true);
    const t0 = performance.now();
    const res = await apiRequest<typeof copilotAnswer>({
      endpoint: `/api/research/sessions/${session.id}/copilot`,
      method: 'POST',
      body: { question: copilotQuestion.trim() },
      requiresAuth: true,
    });
    evidenceMsRef.current += Math.round(performance.now() - t0);
    setCopilotBusy(false);
    if (res.data) {
      setCopilotAnswer(res.data);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setSubmitting(true);
    setError(null);
    const totalMs = openedAtRef.current !== null ? Math.round(performance.now() - openedAtRef.current) : 0;

    const payload: Record<string, unknown> = {
      submittedFinding: finding,
      decisionAction: session.allowedFeatures.showAi ? action : 'independent',
      confidence,
      disagreementReason,
      reviewLimitations,
      firstDecisionMs: firstDecisionMsRef.current ?? totalMs,
      evidenceInspectionMs: evidenceMsRef.current,
      totalReviewMs: totalMs,
    };
    if (showSurvey) {
      payload.usabilityFeedback = {
        susResponses,
        nasaTlx: { mentalDemand, effort },
        perceivedTrust,
        clarityOfFindings,
      };
    }

    const res = await apiRequest<SessionDetail>({
      endpoint: `/api/research/sessions/${session.id}/submit`,
      method: 'POST',
      body: payload,
      requiresAuth: true,
    });
    setSubmitting(false);
    if (res.error || !res.data) {
      setError(res.error?.message || 'Submission failed.');
      return;
    }
    setSession(res.data);
    setSubmitMsg('Session decision and audit metrics recorded cleanly.');
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-8" role="status">
        <SkeletonBlock className="h-10 w-64" />
        <SkeletonBlock className="h-80 w-full" />
      </div>
    );
  }

  if (error && !session) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <ClinicalAlert tone="danger" role="alert" title="Session Unavailable">{error}</ClinicalAlert>
      </div>
    );
  }

  if (!session) return null;

  const caps = session.allowedFeatures;
  const ai = session.aiPayload;
  const completed = session.status === 'completed';

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link href="/dashboard/evaluation-study" className="inline-flex items-center text-xs muted-copy hover:text-[var(--foreground)]">
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Back to Evaluation Study
          </Link>
          <h1 className="mt-1 text-xl font-semibold sm:text-2xl">
            Blinded Case Review: {session.case.caseIdentifier}
          </h1>
          <p className="text-xs muted-copy">
            {session.experimentTitle} · Protocol {session.protocolVersion} · Seq #{session.sequenceIndex + 1}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge tone={caps.showAdaptive ? 'info' : 'neutral'}>
            Condition: {session.condition.replaceAll('_', ' ')}
          </StatusBadge>
          <StatusBadge tone={completed ? 'success' : 'warn'}>{session.status}</StatusBadge>
        </div>
      </div>

      {error && <ClinicalAlert tone="danger" role="alert" title="Submission Error">{error}</ClinicalAlert>}
      {submitMsg && <ClinicalAlert tone="success" title="Saved">{submitMsg}</ClinicalAlert>}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Blinded Clinical Vignette & Vitals */}
        <div className="space-y-5 lg:col-span-5">
          <div className="surface-card space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Clinical Case Summary (Blinded)</h2>
              <StatusBadge tone="neutral">Ground Truth Hidden</StatusBadge>
            </div>
            <p className="text-xs leading-5 text-[var(--foreground)]">
              {session.case.clinicalSummary || 'De-identified thoracic radiograph evaluation case.'}
            </p>
            {Object.keys(session.case.vitalsSnapshot || {}).length > 0 && (
              <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3 text-xs">
                <p className="font-medium">Vitals Snapshot</p>
                <div className="mt-1.5 flex flex-wrap gap-3 tabular-nums muted-copy">
                  {Object.entries(session.case.vitalsSnapshot).map(([k, v]) => (
                    <span key={k}>{k}: <strong>{String(v)}</strong></span>
                  ))}
                </div>
              </div>
            )}
            {caps.showGradCam && ai?.localization?.overlayImageDataUrl ? (
              <div className="space-y-2">
                <p className="text-xs font-medium">Post-Hoc Grad-CAM Overlay (Not Lesion Segmentation)</p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={ai.localization.overlayImageDataUrl}
                  alt="Grad-CAM saliency overlay"
                  className="w-full rounded-md border border-[var(--border)] object-contain"
                />
              </div>
            ) : (
              <div className="rounded-md border border-dashed border-[var(--border)] p-4 text-center text-xs muted-copy">
                Asset key: {session.case.imageAssetKey || 'De-identified linked imaging record'}
              </div>
            )}
          </div>
        </div>

        {/* Right: Condition-Gated AI Assistance & Evidence */}
        <div className="space-y-5 lg:col-span-7">
          {!caps.showAi || !ai ? (
            <ClinicalAlert tone="neutral" title="Condition A — Human Only (AI Output Withheld)">
              All AI scores, uncertainty readouts, Grad-CAM maps, adaptive explanations, and RAG evidence are strictly disabled in this study arm so baseline clinician performance can be measured independently.
            </ClinicalAlert>
          ) : (
            <div className="surface-card space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">AI Screening Output (Immutable Model Findings)</h2>
                <StatusBadge tone={ai.abstention?.abstained ? 'warn' : 'info'}>
                  {ai.abstention?.abstained ? `Abstained (${ai.abstention.policyState})` : 'Screening Signal Available'}
                </StatusBadge>
              </div>

              <div className="grid gap-3 text-xs tabular-nums sm:grid-cols-3">
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                  <span className="muted-copy">Uncalibrated Score</span>
                  <p className="mt-1 text-base font-semibold">
                    {typeof ai.rawScore === 'number' ? ai.rawScore.toFixed(4) : 'Withheld'}
                  </p>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                  <span className="muted-copy">Uncertainty Level</span>
                  <p className="mt-1 text-base font-semibold capitalize">
                    {ai.uncertainty?.uncertaintyLevel || 'N/A'}
                  </p>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                  <span className="muted-copy">Quality Gate</span>
                  <p className="mt-1 text-base font-semibold capitalize">
                    {ai.qualityResult?.status || 'N/A'}
                  </p>
                </div>
              </div>

              {ai.staticSummary && (
                <ClinicalAlert tone="neutral" title="Condition C — Static AI Presentation">
                  {ai.staticSummary.notice} Context switching and grounded Q&amp;A remain locked in this baseline arm.
                </ClinicalAlert>
              )}

              {caps.showAdaptive && (
                <div className="space-y-3 border-t border-[var(--border)] pt-4">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <Sliders className="h-3.5 w-3.5 text-[var(--brand)]" aria-hidden="true" />
                    Adaptive Assistance Mode (Does Not Alter Model Score)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {ASSISTANCE_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => void handleModeSwitch(m.id)}
                        className={`rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                          activeMode === m.id
                            ? 'border-[var(--brand)] bg-[var(--brand)]/10 text-[var(--brand)]'
                            : 'border-[var(--border)] hover:bg-[var(--surface-raised)]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  {adaptedPolicy && (
                    <pre className="max-h-44 overflow-auto rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3 text-[11px]">
                      {JSON.stringify((adaptedPolicy as { presentation?: unknown; sections?: unknown }).sections || adaptedPolicy, null, 2)}
                    </pre>
                  )}
                </div>
              )}

              {caps.showRag && adaptedCitations.length > 0 && (
                <div className="space-y-2 border-t border-[var(--border)] pt-4">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <BookOpen className="h-3.5 w-3.5 text-[var(--brand)]" aria-hidden="true" />
                    Retrieved Literature Citations ({adaptedCitations.length})
                  </div>
                  <div className="space-y-2">
                    {adaptedCitations.map((c) => (
                      <div key={c.evidenceId} className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3 text-xs">
                        <p className="font-semibold">{c.documentTitle}</p>
                        <p className="mt-1 muted-copy">{c.relevantPassage}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {caps.showCopilot && (
                <div className="space-y-3 border-t border-[var(--border)] pt-4">
                  <p className="text-xs font-semibold">Evidence-Bounded Case Copilot</p>
                  <form onSubmit={(e) => void handleAskCopilot(e)} className="flex gap-2">
                    <input
                      value={copilotQuestion}
                      onChange={(e) => setCopilotQuestion(e.target.value)}
                      placeholder="Ask about findings, mimics, or uncertainty..."
                      className="flex-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
                    />
                    <button type="submit" disabled={copilotBusy} className="primary-action px-3 py-1.5 text-xs">
                      <Send className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      {copilotBusy ? 'Querying...' : 'Ask'}
                    </button>
                  </form>
                  {copilotAnswer && (
                    copilotAnswer.blocked ? (
                      <ClinicalAlert tone="danger" title="Guardrail Blocked Request">
                        {copilotAnswer.guardrail?.reasons?.join(' ') || 'Query blocked by Responsible AI policy.'}
                      </ClinicalAlert>
                    ) : (
                      <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3 text-xs space-y-1.5">
                        <p>{copilotAnswer.explanation?.contextAwareExplanation}</p>
                        <p className="muted-copy">
                          Verified citations: {(copilotAnswer.explanation?.supportingEvidenceIds || []).join(', ') || 'None'}
                        </p>
                      </div>
                    )
                  )}
                </div>
              )}
            </div>
          )}

          {/* Decision & Usability Capture Form */}
          <form onSubmit={(e) => void handleSubmit(e)} className="surface-card space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Clinician Assessment &amp; Usability Submission</h2>
              <span className="inline-flex items-center gap-1 text-xs muted-copy">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Timing recorded automatically
              </span>
            </div>

            {completed && (
              <ClinicalAlert tone="warn" title="Immutable Completed Session">
                This session is locked after completion. Only an investigator with audited amendment justification can modify recorded observations.
              </ClinicalAlert>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium" htmlFor="finding-select">Submitted Finding</label>
                <select
                  id="finding-select"
                  value={finding}
                  disabled={completed}
                  onChange={(e) => {
                    markDecisionTiming();
                    setFinding(e.target.value as typeof finding);
                  }}
                  className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
                >
                  <option value="positive">Positive (Consolidation / Pneumonia Signal)</option>
                  <option value="negative">Negative (No Pneumonia Finding)</option>
                  <option value="indeterminate">Indeterminate / Escalate Review</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium" htmlFor="action-select">Decision Action</label>
                <select
                  id="action-select"
                  value={caps.showAi ? action : 'independent'}
                  disabled={completed || !caps.showAi}
                  onChange={(e) => {
                    markDecisionTiming();
                    setAction(e.target.value as typeof action);
                  }}
                  className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
                >
                  <option value="independent">Independent Assessment</option>
                  {caps.showAi && (
                    <>
                      <option value="accept">Accept AI Suggestion</option>
                      <option value="override_reject">Override / Reject AI Suggestion</option>
                      <option value="correct">Correct AI Finding</option>
                      <option value="abstain_escalate">Escalate Due to Abstention / Uncertainty</option>
                    </>
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium" htmlFor="conf-range">
                Reviewer Confidence: {confidence.toFixed(2)}
              </label>
              <input
                id="conf-range"
                type="range"
                min={0}
                max={1}
                step={0.05}
                disabled={completed}
                value={confidence}
                onChange={(e) => setConfidence(Number(e.target.value))}
                className="mt-1 w-full"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium" htmlFor="disagree-input">Clinical / Disagreement Notes</label>
                <textarea
                  id="disagree-input"
                  rows={2}
                  disabled={completed}
                  value={disagreementReason}
                  onChange={(e) => setDisagreementReason(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium" htmlFor="lim-input">Observed Limitations / Uncertainty Clarity</label>
                <textarea
                  id="lim-input"
                  rows={2}
                  disabled={completed}
                  value={reviewLimitations}
                  onChange={(e) => setReviewLimitations(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="border-t border-[var(--border)] pt-3">
              <label className="flex items-center gap-2 text-xs font-medium">
                <input type="checkbox" checked={showSurvey} disabled={completed} onChange={(e) => setShowSurvey(e.target.checked)} />
                Include System Usability Scale (SUS 10-item) &amp; NASA-TLX Cognitive Load Survey
              </label>

              {showSurvey && (
                <div className="mt-3 space-y-3 rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-4 text-xs">
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {SUS_ITEMS.map((prompt, idx) => (
                      <div key={prompt} className="flex items-center justify-between gap-2">
                        <span className="line-clamp-2">{idx + 1}. {prompt}</span>
                        <select
                          aria-label={`SUS item ${idx + 1}`}
                          value={susResponses[idx]}
                          onChange={(e) => {
                            const next = [...susResponses];
                            next[idx] = Number(e.target.value);
                            setSusResponses(next);
                          }}
                          className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1"
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n} value={n}>{n}</option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                  <div className="grid gap-3 border-t border-[var(--border)] pt-3 sm:grid-cols-4">
                    <label className="block">
                      Mental Demand (1-5)
                      <input type="number" min={1} max={5} value={mentalDemand} onChange={(e) => setMentalDemand(Number(e.target.value))} className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1" />
                    </label>
                    <label className="block">
                      Effort (1-5)
                      <input type="number" min={1} max={5} value={effort} onChange={(e) => setEffort(Number(e.target.value))} className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1" />
                    </label>
                    <label className="block">
                      Perceived Trust (1-5)
                      <input type="number" min={1} max={5} value={perceivedTrust} onChange={(e) => setPerceivedTrust(Number(e.target.value))} className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1" />
                    </label>
                    <label className="block">
                      Findings Clarity (1-5)
                      <input type="number" min={1} max={5} value={clarityOfFindings} onChange={(e) => setClarityOfFindings(Number(e.target.value))} className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1" />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {!completed ? (
              <button type="submit" disabled={submitting} className="primary-action px-4 py-2 text-xs">
                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {submitting ? 'Submitting...' : 'Submit Evaluation & Record Timing'}
              </button>
            ) : (
              <div className="flex items-center gap-2 text-xs muted-copy">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                Recorded total review time: {session.timing.totalReviewMs} ms · Interactions: {session.timing.interactionCount}
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}

export default function SessionWorkspacePage() {
  return (
    <ProtectedRoute>
      <SessionWorkspaceContent />
    </ProtectedRoute>
  );
}
