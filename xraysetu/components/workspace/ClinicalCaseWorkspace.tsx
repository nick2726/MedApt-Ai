'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Columns2,
  Download,
  Info,
  Maximize,
  Minimize,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import jsPDF from 'jspdf';
import HeatmapViewer from '@/components/ui/HeatmapViewer';
import LongitudinalComparePanel from '@/components/ui/LongitudinalComparePanel';
import FindingEvidenceExplorer from '@/components/ui/FindingEvidenceExplorer';
import AssistancePreferences from '@/components/ui/AssistancePreferences';
import AdaptiveAssistancePanel from '@/components/ui/AdaptiveAssistancePanel';
import ClinicalCopilot from '@/components/ui/ClinicalCopilot';
import ExplainabilityPanel from '@/components/ui/ExplainabilityPanel';
import ControlledToolPanel from '@/components/ui/ControlledToolPanel';
import DecisionReplayPanel from '@/components/ui/DecisionReplayPanel';
import TrustCenterPanel from '@/components/ui/TrustCenterPanel';
import IntegrationStatusPanel from '@/components/ui/IntegrationStatusPanel';
import { ClinicalAlert, SkeletonBlock, StatusBadge } from '@/components/ui/DesignPrimitives';
import { AssistanceContext, AssistanceMode, DEFAULT_ASSISTANCE_CONTEXT, NormalizedAnalysisResult } from '@/types';
import { contextFromStorage, normalizeAnalysisResult } from '@/utils/analysisAdapter';
import { apiRequest } from '@/utils/apiClient';

type CanonicalMode = 'focused_review' | 'detailed_review' | 'teaching' | 'specialist_review';
type WorkspaceTab = 'overview' | 'ai_findings' | 'evidence' | 'ai_copilot' | 'clinical_review' | 'decision_history';

const WORKSPACE_TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'ai_findings', label: 'AI Findings' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'ai_copilot', label: 'AI Copilot' },
  { id: 'clinical_review', label: 'Clinical Review' },
  { id: 'decision_history', label: 'Decision History' },
];

const modeLabels: Record<CanonicalMode, string> = {
  focused_review: 'Focused review',
  detailed_review: 'Detailed review',
  teaching: 'Teaching',
  specialist_review: 'Specialist review',
};

function resolveCanonicalMode(mode: AssistanceMode | string | undefined): CanonicalMode {
  if (mode === 'detailed_review' || mode === 'evidence') return 'detailed_review';
  if (mode === 'teaching' || mode === 'explain') return 'teaching';
  if (mode === 'specialist_review') return 'specialist_review';
  return 'focused_review';
}

function scoreLabel(scoreType?: string) {
  if (scoreType === 'calibrated_probability') return 'Calibrated probability';
  if (scoreType === 'demo_fixture_score') return 'Synthetic demo fixture score';
  if (scoreType === 'heuristic_score') return 'Uncalibrated heuristic score';
  if (scoreType === 'uncalibrated_model_score') return 'Uncalibrated model score';
  return 'Score; calibration not specified';
}

function AnalysisStatusNotice({ result }: { result: NormalizedAnalysisResult }) {
  if (result.status === 'complete') return null;
  const indeterminate = result.status === 'indeterminate';
  return (
    <ClinicalAlert
      tone={indeterminate || result.status === 'quality_failed' ? 'warn' : 'info'}
      title={indeterminate ? 'Indeterminate — clinician review required.' : `Analysis status: ${result.status.replace('_', ' ')}`}
    >
      {result.statusReason && <p>{result.statusReason}</p>}
      {indeterminate && (
        <p className="mt-1">No reliable conclusion is displayed, and abstention does not indicate a normal scan.</p>
      )}
    </ClinicalAlert>
  );
}

function QualityStatus({ result }: { result: NormalizedAnalysisResult }) {
  const passed = result.qualityStatus.status === 'passed';
  return (
    <div
      className={`rounded-lg border p-3.5 text-xs ${
        passed
          ? 'border-emerald-200 bg-[var(--success-bg)] text-[var(--foreground)] dark:border-emerald-800/70'
          : 'border-amber-200 bg-[var(--warn-bg)] text-[var(--foreground)] dark:border-amber-800/70'
      }`}
    >
      <div className="font-semibold">Scan quality: {result.qualityStatus.status.replace('_', ' ')}</div>
      <p className="mt-1 muted-copy">{result.qualityStatus.message}</p>
      {result.qualityStatus.reasons?.length ? (
        <ul className="mt-2 list-disc space-y-0.5 pl-4">
          {result.qualityStatus.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      ) : null}
      {result.qualityStatus.checks && (
        <div className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {Object.entries(result.qualityStatus.checks).map(([check, value]) => (
            <div key={check} className="rounded border border-[var(--border)] bg-[var(--surface)] p-1.5">
              <span className="block capitalize muted-copy">{check.replace(/([A-Z])/g, ' $1')}</span>
              <strong>{String(value).replace('_', ' ')}</strong>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ClinicalCaseWorkspace({ analysisId: explicitAnalysisId }: { analysisId?: string }) {
  const searchParams = useSearchParams();
  const queryAnalysisId = explicitAnalysisId || searchParams.get('analysisId');

  const [result, setResult] = useState<NormalizedAnalysisResult | null>(null);
  const [context, setContext] = useState<AssistanceContext>({ ...DEFAULT_ASSISTANCE_CONTEXT });
  const [originalImageUrl, setOriginalImageUrl] = useState('');
  const [mode, setMode] = useState<CanonicalMode>('focused_review');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [viewerTab, setViewerTab] = useState<'single' | 'compare'>('single');
  const [focusScan, setFocusScan] = useState(false);
  const [isAdaptingMode, setIsAdaptingMode] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [reviewReason, setReviewReason] = useState('');
  const [correctedFinding, setCorrectedFinding] = useState('');
  const [disagreementObservation, setDisagreementObservation] = useState('');
  const [disagreementReasons, setDisagreementReasons] = useState('');
  const [disagreementEscalate, setDisagreementEscalate] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [reviewStatus, setReviewStatus] = useState('unreviewed');
  const [auditEvents, setAuditEvents] = useState<Array<{ event_type: string; created_at: string }>>([]);
  const [auditIntegrity, setAuditIntegrity] = useState<{ valid: boolean; eventCount?: number } | null>(null);

  const loadAnalysis = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const storedContext = contextFromStorage(sessionStorage.getItem('assistanceContext'));
      if (queryAnalysisId && queryAnalysisId !== 'session') {
        const detail = await apiRequest<Record<string, unknown>>({
          endpoint: `/api/analyses/${queryAnalysisId}`,
          method: 'GET',
          requiresAuth: true,
        });
        if (detail.error || !detail.data) {
          setLoadError(detail.error?.message || 'Unable to load the requested analysis record.');
          setResult(null);
          return;
        }
        const normalized = normalizeAnalysisResult(detail.data, storedContext);
        setContext(normalized.assistanceContext);
        setMode(resolveCanonicalMode(normalized.assistanceContext.assistanceMode));
        setResult(normalized);
        setReviewStatus(typeof normalized.raw?.humanReview?.status === 'string' ? normalized.raw.humanReview.status : 'unreviewed');
        setAuditEvents(Array.isArray(normalized.raw?.audit?.events) ? normalized.raw.audit.events : []);

        // Reuse session preview image when navigating immediately after upload
        const storedImage = sessionStorage.getItem('originalImageUrl');
        const storedRaw = sessionStorage.getItem('xrayResult');
        let matchedSessionImage = false;
        if (storedImage && storedRaw) {
          try {
            const parsedStored = JSON.parse(storedRaw);
            const sid = parsedStored?.data?.analysisId || parsedStored?.analysisId;
            if (sid === queryAnalysisId) {
              setOriginalImageUrl(storedImage);
              matchedSessionImage = true;
            }
          } catch {
            /* ignore */
          }
        }
        if (!matchedSessionImage) setOriginalImageUrl('/placeholder-xray.png');

        const verify = await apiRequest<{ integrity?: { valid: boolean; eventCount?: number } }>({
          endpoint: `/api/analyses/${queryAnalysisId}/audit-verify`,
          method: 'GET',
          requiresAuth: true,
          retries: 0,
        });
        if (!verify.error && verify.data?.integrity) setAuditIntegrity(verify.data.integrity);
        return;
      }

      const stored = sessionStorage.getItem('xrayResult');
      const storedImage = sessionStorage.getItem('originalImageUrl');
      if (!stored || !storedImage) {
        setResult(null);
        return;
      }
      const parsed = JSON.parse(stored);
      const raw = parsed?.data ?? parsed;
      const normalized = normalizeAnalysisResult(raw, storedContext);
      setContext(normalized.assistanceContext);
      setMode(resolveCanonicalMode(normalized.assistanceContext.assistanceMode));
      setResult(normalized);
      setReviewStatus(typeof normalized.raw?.humanReview?.status === 'string' ? normalized.raw.humanReview.status : 'unreviewed');
      setAuditEvents(Array.isArray(normalized.raw?.audit?.events) ? normalized.raw.audit.events : []);
      setOriginalImageUrl(storedImage);

      const liveId = normalized.raw?.analysisId;
      if (typeof liveId === 'string' && liveId) {
        const [detail, verify] = await Promise.all([
          apiRequest<Record<string, unknown>>({ endpoint: `/api/analyses/${liveId}`, method: 'GET', requiresAuth: true, retries: 0 }),
          apiRequest<{ integrity?: { valid: boolean; eventCount?: number } }>({ endpoint: `/api/analyses/${liveId}/audit-verify`, method: 'GET', requiresAuth: true, retries: 0 }),
        ]);
        if (!detail.error && Array.isArray(detail.data?.events)) {
          setAuditEvents(detail.data.events as Array<{ event_type: string; created_at: string }>);
        }
        if (!verify.error && verify.data?.integrity) setAuditIntegrity(verify.data.integrity);
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Failed to load analysis results.');
      setResult(null);
    } finally {
      setIsLoading(false);
    }
  }, [queryAnalysisId]);

  useEffect(() => {
    void loadAnalysis();
  }, [loadAnalysis]);

  const updateContext = async (next: AssistanceContext) => {
    const resolved = resolveCanonicalMode(next.assistanceMode);
    const updated: AssistanceContext = { ...next, assistanceMode: resolved };
    setContext(updated);
    setMode(resolved);
    try {
      sessionStorage.setItem('assistanceContext', JSON.stringify(updated));
    } catch {
      /* ignore */
    }

    const analysisId = result?.raw?.analysisId;
    if (typeof analysisId === 'string' && analysisId) {
      setIsAdaptingMode(true);
      const res = await apiRequest<Record<string, any>>({
        endpoint: `/api/analyses/${analysisId}/adapt-mode`,
        method: 'POST',
        body: { assistanceContext: updated },
        requiresAuth: true,
        retries: 0,
      });
      setIsAdaptingMode(false);
      if (!res.error && res.data) {
        setResult((prev) =>
          prev
            ? {
                ...prev,
                assistanceContext: updated,
                adaptivePolicy: res.data?.policy ?? prev.adaptivePolicy,
                explanation: res.data?.explanation ?? prev.explanation,
                guardrails: res.data?.guardrails ?? prev.guardrails,
                evidence: res.data?.evidence ?? prev.evidence,
              }
            : prev,
        );
      }
    }
  };

  const handleDownloadReport = async () => {
    if (!result) return;
    setIsDownloading(true);
    try {
      const doc = new jsPDF();
      doc.setFontSize(18);
      doc.text('MedAdapt AI — Research Prototype Analysis Report', 20, 20);
      doc.setFontSize(10);
      doc.text(`Generated: ${new Date().toLocaleString()}`, 20, 28);
      doc.text(`Model: ${result.modelName} (${result.modelVersion})`, 20, 36);
      doc.text(`Status: ${result.status.replace('_', ' ')}`, 20, 44);
      let y = 56;
      result.predictions.slice(0, 5).forEach((prediction) => {
        doc.text(`${prediction.label}: ${(prediction.confidence * 100).toFixed(1)}% — ${scoreLabel(prediction.scoreType)}`, 20, y);
        y += 8;
      });
      doc.text(`Quality: ${result.qualityStatus.message}`, 20, y + 6);
      doc.text('Research prototype only — not a medical device. Clinician review remains final.', 20, y + 20);
      doc.save(`xray-analysis-${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch {
      setActionMessage('Unable to generate PDF report in this browser session.');
    } finally {
      setIsDownloading(false);
    }
  };

  const submitReviewAction = async (
    action: 'quality_override' | 'start_review' | 'question' | 'accept' | 'reject' | 'correct' | 'request_additional_review' | 'mark_reviewed' | 'finalize',
  ) => {
    const analysisId = result?.raw?.analysisId;
    if (!analysisId) {
      setActionMessage('Human-review actions require a live server analysis record; demo results are not persisted.');
      return;
    }
    if ((action === 'quality_override' || action === 'question' || action === 'reject' || action === 'correct' || action === 'request_additional_review') && !reviewReason.trim()) {
      setActionMessage('Please provide a reason for this review action.');
      return;
    }
    if (action === 'finalize' && !correctedFinding.trim()) {
      setActionMessage('Please provide an explicit final clinical decision.');
      return;
    }
    if (action === 'correct' && !correctedFinding.trim()) {
      setActionMessage('Please provide the corrected finding.');
      return;
    }
    setActionLoading(true);
    setActionMessage('');
    const response = await apiRequest({
      endpoint: `/api/analyses/${analysisId}/actions`,
      method: 'POST',
      body: {
        action,
        reason: reviewReason.trim() || undefined,
        corrected_finding: action === 'correct' ? { label: correctedFinding.trim() } : undefined,
        final_decision: action === 'finalize' ? { decision: correctedFinding.trim() || result.topPrediction?.label || 'Reviewed' } : undefined,
      },
      requiresAuth: true,
    });
    setActionLoading(false);
    if (response.error) {
      setActionMessage(response.error.message);
      return;
    }
    const persisted = response.data as { human_review_status?: string; events?: Array<{ event_type: string; created_at: string }> } | null;
    if (persisted?.human_review_status) setReviewStatus(persisted.human_review_status);
    if (persisted?.events) setAuditEvents(persisted.events);
    if (action === 'quality_override') {
      setResult((previous) =>
        previous
          ? {
              ...previous,
              status: 'complete',
              qualityStatus: {
                ...previous.qualityStatus,
                status: 'passed',
                message: 'Quality warning overridden by clinician; technical checks remain non-clinical.',
              },
            }
          : previous,
      );
    }
    setActionMessage(`Review action recorded: ${action.replaceAll('_', ' ')}.`);
  };

  const submitDisagreementRecord = async () => {
    const analysisId = result?.raw?.analysisId;
    if (!analysisId) {
      setActionMessage('Disagreement records require a live server analysis record.');
      return;
    }
    if (!correctedFinding.trim() || !disagreementObservation.trim()) {
      setActionMessage('Provide both your independent clinician assessment and detailed observation.');
      return;
    }
    setActionLoading(true);
    setActionMessage('');
    const resp = await apiRequest<any>({
      endpoint: `/api/analyses/${analysisId}/disagreements`,
      method: 'POST',
      body: {
        clinicianAssessment: correctedFinding.trim(),
        clinicianObservation: disagreementObservation.trim(),
        disagreementReasons: disagreementReasons.split(',').map((s) => s.trim()).filter(Boolean),
        supportingEvidenceIds: result?.explanation?.supportingEvidenceIds || [],
        escalatedForReview: disagreementEscalate,
      },
      requiresAuth: true,
    });
    setActionLoading(false);
    if (resp.error) {
      setActionMessage(resp.error.message);
      return;
    }
    if (disagreementEscalate) setReviewStatus('additional_review_requested');
    setResult((prev) =>
      prev
        ? {
            ...prev,
            disagreementRecords: [...(prev.disagreementRecords || []), resp.data],
          }
        : prev,
    );
    setDisagreementObservation('');
    setDisagreementReasons('');
    setActionMessage('Doctor-AI disagreement recorded while preserving original AI output immutably.');
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-8" role="status">
        <SkeletonBlock className="h-14 w-full" />
        <div className="grid gap-6 lg:grid-cols-2">
          <SkeletonBlock className="h-[460px] w-full" />
          <SkeletonBlock className="h-[460px] w-full" />
        </div>
        <span className="sr-only">Loading analysis…</span>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <ClinicalAlert
          tone="danger"
          role="alert"
          title="Unable to load analysis"
          action={
            <div className="flex gap-2">
              <button type="button" onClick={() => void loadAnalysis()} className="primary-action px-3 py-1.5 text-xs">
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Retry
              </button>
              <Link href="/dashboard/cases" className="secondary-action px-3 py-1.5 text-xs">
                Case Library
              </Link>
            </div>
          }
        >
          {loadError}
        </ClinicalAlert>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <div className="surface-card p-8">
          <h1 className="text-xl font-semibold">No active analysis session</h1>
          <p className="mt-2 text-sm muted-copy">
            Start a new chest X-ray analysis or open a persisted case from the Case Library.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link className="primary-action px-4 py-2 text-xs" href="/dashboard/analysis/new">
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Start analysis
            </Link>
            <Link className="secondary-action px-4 py-2 text-xs" href="/dashboard/cases">
              Open Case Library
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const top = result.status === 'indeterminate' ? null : result.topPrediction;
  const currentMode = mode;
  const analysisId = typeof result.raw?.analysisId === 'string' ? result.raw.analysisId : '';

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 px-4 py-5 sm:px-6">
      {/* Pinned Header + Essential Safety & Abstention Banner (Visible Across All Tabs) */}
      <div className="surface-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold">Clinical Workspace</h1>
              <StatusBadge tone={result.status === 'indeterminate' || result.status === 'quality_failed' ? 'warn' : 'info'} className="capitalize">
                {result.status.replaceAll('_', ' ')}
              </StatusBadge>
              {auditIntegrity && (
                <StatusBadge tone={auditIntegrity.valid ? 'success' : 'danger'}>
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Audit chain: {auditIntegrity.valid ? 'Verified' : 'Integrity mismatch'}
                </StatusBadge>
              )}
              {result.isDemo && <StatusBadge tone="warn">Synthetic Demo</StatusBadge>}
            </div>
            <p className="mt-1 text-xs muted-copy">
              Research prototype only — uncalibrated model outputs and uncertainty bounds require independent clinician review.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFocusScan((f) => !f)}
              className="secondary-action px-2.5 py-1.5 text-xs"
            >
              {focusScan ? <Minimize className="mr-1 h-3.5 w-3.5" /> : <Maximize className="mr-1 h-3.5 w-3.5" />}
              {focusScan ? 'Show tabs' : 'Focus scan'}
            </button>
            <Link href="/dashboard/analysis/new" className="secondary-action px-2.5 py-1.5 text-xs">
              New analysis
            </Link>
            <button type="button" onClick={handleDownloadReport} disabled={isDownloading} className="primary-action px-3 py-1.5 text-xs">
              <Download className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              {isDownloading ? 'Exporting…' : 'Export PDF'}
            </button>
          </div>
        </div>

        <AnalysisStatusNotice result={result} />
      </div>

      {/* Main Split: Persistent Medical Image Viewer + Contextual Tabbed Panel */}
      <div className={`grid gap-5 ${focusScan ? 'grid-cols-1' : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] items-start'}`}>
        {/* Persistent Image Viewport */}
        <section className="surface-card space-y-3 p-4" aria-label="Medical image viewer">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold">Chest Radiograph Viewport</h2>
              {analysisId && <span className="font-mono text-xs muted-copy">{analysisId.slice(0, 8)}</span>}
            </div>
            <div className="inline-flex rounded-md border border-[var(--border)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewerTab('single')}
                className={`rounded px-2.5 py-1 font-medium ${viewerTab === 'single' ? 'bg-[var(--brand)] text-white' : 'muted-copy'}`}
              >
                Single study
              </button>
              <button
                type="button"
                onClick={() => setViewerTab('compare')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${viewerTab === 'compare' ? 'bg-[var(--brand)] text-white' : 'muted-copy'}`}
              >
                <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                Longitudinal compare
              </button>
            </div>
          </div>

          {viewerTab === 'single' ? (
            <HeatmapViewer
              originalImageUrl={originalImageUrl || '/placeholder-xray.png'}
              heatmapUrl={result.localization.heatmapUrl}
              artifacts={result.localization.artifacts}
              modelLayer={result.localization.modelLayer}
              modelVersion={result.localization.modelVersion || result.modelVersion}
              sanityCheck={result.localization.sanityCheck}
              limitations={result.localization.limitations}
              regions={result.localization.regions}
              className="aspect-square w-full max-h-[640px]"
            />
          ) : (
            <LongitudinalComparePanel currentResult={result} currentImageUrl={originalImageUrl || '/placeholder-xray.png'} />
          )}
        </section>

        {/* Contextual Tabbed Panel (Only Active Tab Content Shown) */}
        {!focusScan && (
          <section className="surface-card overflow-hidden" aria-label="Case clinical tools">
            <div className="flex flex-wrap border-b border-[var(--border)] bg-[var(--surface-raised)] px-2 pt-2" role="tablist" aria-label="Workspace sections">
              {WORKSPACE_TABS.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`border-b-2 px-3 py-2.5 text-xs font-medium transition-colors ${
                      selected
                        ? 'border-[var(--brand)] text-[var(--brand)]'
                        : 'border-transparent muted-copy hover:text-[var(--foreground)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div role="tabpanel" className="space-y-4 p-4">
              {activeTab === 'overview' && (
                <>
                  <dl className="grid gap-3 text-xs sm:grid-cols-2">
                    <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                      <dt className="muted-copy">Case ID</dt>
                      <dd className="mt-0.5 break-all font-mono font-medium">{analysisId || 'Local session'}</dd>
                    </div>
                    <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                      <dt className="muted-copy">Active Model</dt>
                      <dd className="mt-0.5 font-medium">{result.modelName}</dd>
                      <dd className="font-mono text-[11px] muted-copy">{result.modelVersion}</dd>
                    </div>
                    <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                      <dt className="muted-copy">Clinical Context</dt>
                      <dd className="mt-0.5 capitalize">{context.clinicalSetting} · {context.clinicalTask.replace('_', ' ')} · {context.urgency}</dd>
                    </div>
                    <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                      <dt className="muted-copy">Review State</dt>
                      <dd className="mt-0.5 font-semibold capitalize">{reviewStatus.replaceAll('_', ' ')}</dd>
                    </div>
                  </dl>

                  <QualityStatus result={result} />

                  <div className="rounded-lg border border-[var(--border)] p-3">
                    <AssistancePreferences value={context} onChange={(next) => void updateContext(next)} compact />
                  </div>
                </>
              )}

              {activeTab === 'ai_findings' && (
                <div className="space-y-4 text-xs">
                  {/* Adaptive Mode Selector */}
                  <div className="flex flex-wrap rounded-md border border-[var(--border)] p-0.5" role="tablist" aria-label="Result presentation mode">
                    {(Object.keys(modeLabels) as CanonicalMode[]).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        role="tab"
                        disabled={isAdaptingMode}
                        aria-selected={currentMode === tab}
                        onClick={() => void updateContext({ ...context, assistanceMode: tab })}
                        className={`flex-1 rounded px-2 py-1.5 text-xs font-medium transition ${
                          currentMode === tab ? 'bg-[var(--brand)] text-white' : 'muted-copy hover:text-[var(--foreground)]'
                        }`}
                      >
                        {modeLabels[tab]}
                      </button>
                    ))}
                  </div>

                  {/* Top Prediction */}
                  {top ? (
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-4 space-y-2.5">
                      <div className="flex items-start gap-2.5">
                        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--brand)]" aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-base font-semibold">{top.label}</h3>
                            <strong className="text-base tabular-nums text-[var(--brand)]">{Math.round(top.confidence * 100)}%</strong>
                          </div>
                          <p className="muted-copy">{scoreLabel(top.scoreType)} · {top.source || 'unknown source'}</p>
                        </div>
                      </div>
                      <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800">
                        <div className="h-2 rounded-full bg-[var(--brand)]" style={{ width: `${top.confidence * 100}%` }} />
                      </div>
                    </div>
                  ) : (
                    <ClinicalAlert tone="warn" title="No binary prediction returned">
                      <Link href="/dashboard/analysis/new" className="underline">Upload another chest X-ray</Link>
                    </ClinicalAlert>
                  )}

                  {/* Uncertainty & Abstention Telemetry */}
                  {(result.uncertainty || result.abstention || result.calibration) && (
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <strong>Uncertainty &amp; abstention policy</strong>
                        {result.abstention && (
                          <StatusBadge tone={result.abstention.abstained ? 'warn' : 'info'}>
                            {result.abstention.policyState.replaceAll('_', ' ')}
                          </StatusBadge>
                        )}
                      </div>
                      {result.uncertainty && (
                        <div className="grid grid-cols-2 gap-2 tabular-nums">
                          <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-2">Level: <strong className="capitalize">{result.uncertainty.uncertaintyLevel}</strong></div>
                          <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-2">Entropy: <strong>{result.uncertainty.predictiveEntropy.toFixed(3)} bits</strong></div>
                          {result.uncertainty.epistemicStd !== null && (
                            <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-2">MC Std: <strong>{result.uncertainty.epistemicStd.toFixed(4)}</strong></div>
                          )}
                          <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-2">Margin: <strong>{result.uncertainty.decisionBoundaryMargin.toFixed(3)}</strong></div>
                        </div>
                      )}
                      {result.calibration && (
                        <p className="muted-copy">
                          <strong>Calibration:</strong>{' '}
                          {result.calibration.status === 'calibrated' && result.calibration.calibratedProbability !== null
                            ? `${(result.calibration.calibratedProbability * 100).toFixed(1)}% (${result.calibration.method})`
                            : result.calibration.message}
                        </p>
                      )}
                      {result.abstention?.reasons?.length ? (
                        <ul className="list-disc pl-4 text-[var(--warn)]">
                          {result.abstention.reasons.map((reason) => <li key={reason}>{reason}</li>)}
                        </ul>
                      ) : null}
                    </div>
                  )}

                  {/* Mode-Specific Presentation Sections */}
                  {currentMode === 'focused_review' && result.adaptivePolicy?.sections?.outstandingReviewRequirements && (
                    <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                      <strong>Outstanding review:</strong> {result.adaptivePolicy.sections.outstandingReviewRequirements.requiredNextStep}
                    </div>
                  )}
                  {currentMode === 'detailed_review' && result.adaptivePolicy?.sections?.alternativeInterpretations?.length ? (
                    <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                      <strong>Evidence-bounded alternative considerations:</strong>
                      <ul className="mt-1 list-disc space-y-1 pl-4 muted-copy">
                        {result.adaptivePolicy.sections.alternativeInterpretations.map((alt: string) => <li key={alt}>{alt}</li>)}
                      </ul>
                    </div>
                  ) : null}
                  {currentMode === 'teaching' && (
                    <div className="space-y-2">
                      {Array.isArray(result.adaptivePolicy?.sections?.medicalTerminology) && (
                        <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3 space-y-1">
                          <strong>Medical &amp; AI terminology glossary</strong>
                          <ul className="space-y-1 muted-copy">
                            {result.adaptivePolicy.sections.medicalTerminology.map((item: { term: string; explanation: string }) => (
                              <li key={item.term}><strong className="text-[var(--foreground)]">{item.term}:</strong> {item.explanation}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {Array.isArray(result.adaptivePolicy?.sections?.anatomyAndConcepts) && (
                        <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                          <strong>Chest radiograph anatomy &amp; concepts</strong>
                          <ul className="mt-1 list-disc space-y-0.5 pl-4 muted-copy">
                            {result.adaptivePolicy.sections.anatomyAndConcepts.map((c: string) => <li key={c}>{c}</li>)}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                  {currentMode === 'specialist_review' && (
                    <div className="space-y-2">
                      {result.adaptivePolicy?.sections?.technicalModelMetadata && (
                        <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                          <strong>Technical model metadata:</strong> {result.adaptivePolicy.sections.technicalModelMetadata.modelId || result.modelName} · Preprocessing {result.adaptivePolicy.sections.technicalModelMetadata.preprocessingVersion || result.preprocessingVersion || 'n/a'}
                        </div>
                      )}
                    </div>
                  )}

                  {result.explanation && (
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong>Structured Explanation ({result.explanation.provider})</strong>
                        <StatusBadge tone={result.guardrails?.output?.passed !== false ? 'success' : 'warn'}>
                          Guardrails: {result.guardrails?.output?.state?.replaceAll('_', ' ') || 'verified'}
                        </StatusBadge>
                      </div>
                      <p className="leading-5 muted-copy">{result.explanation.contextAwareExplanation}</p>
                      {result.explanation.unsupportedOrUnansweredQuestions?.length ? (
                        <p className="text-[var(--warn)]">Scope/evidence notice: {result.explanation.unsupportedOrUnansweredQuestions.join(' ')}</p>
                      ) : null}
                    </div>
                  )}

                  <AdaptiveAssistancePanel context={context} adaptivePolicy={result.adaptivePolicy} />
                  <ExplainabilityPanel result={result} />
                </div>
              )}

              {activeTab === 'evidence' && <FindingEvidenceExplorer result={result} />}

              {activeTab === 'ai_copilot' && <ClinicalCopilot result={result} />}

              {activeTab === 'clinical_review' && (
                <div className="space-y-4 text-xs">
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                      <span className="eyebrow">Original AI Signal (Immutable)</span>
                      <p className="mt-1 font-semibold">{top ? `${top.label} (${Math.round(top.confidence * 100)}%)` : 'Abstained / No call'}</p>
                      <p className="mt-0.5 muted-copy">Raw score: {typeof result.rawScore === 'number' ? result.rawScore.toFixed(4) : 'n/a'} · {result.modelVersion}</p>
                    </div>
                    <div className="rounded-md border border-[var(--brand)]/40 bg-[var(--brand)]/5 p-3">
                      <span className="eyebrow">Clinician Assessment</span>
                      <p className="mt-1 font-semibold">{correctedFinding.trim() || (reviewStatus === 'accepted' ? 'Agreed with AI signal' : reviewStatus.replaceAll('_', ' '))}</p>
                      <p className="mt-0.5 muted-copy">{reviewReason.trim() || disagreementObservation.trim() || 'No revision notes entered yet.'}</p>
                    </div>
                  </div>

                  <textarea
                    value={reviewReason}
                    onChange={(event) => setReviewReason(event.target.value)}
                    placeholder="Reason or clinical rationale (required for override, question, reject, correct, and escalation)"
                    className="field-control min-h-16"
                  />
                  <input
                    value={correctedFinding}
                    onChange={(event) => setCorrectedFinding(event.target.value)}
                    placeholder="Independent clinician assessment / corrected finding or final decision"
                    className="field-control"
                  />

                  <div className="flex flex-wrap gap-1.5">
                    {result.qualityStatus.status === 'needs_review' && (
                      <button type="button" disabled={actionLoading} onClick={() => submitReviewAction('quality_override')} className="secondary-action px-2.5 py-1.5 text-xs">
                        Override quality warning
                      </button>
                    )}
                    {(['start_review', 'question', 'accept', 'correct', 'reject', 'request_additional_review', 'mark_reviewed', 'finalize'] as const).map((action) => (
                      <button key={action} type="button" disabled={actionLoading} onClick={() => submitReviewAction(action)} className="secondary-action px-2.5 py-1.5 text-xs capitalize">
                        {action.replaceAll('_', ' ')}
                      </button>
                    ))}
                  </div>

                  <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3 space-y-2">
                    <strong>Doctor–AI Disagreement Record</strong>
                    <textarea
                      value={disagreementObservation}
                      onChange={(e) => setDisagreementObservation(e.target.value)}
                      placeholder="Document independent clinical observation..."
                      rows={2}
                      className="field-control"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={disagreementReasons}
                        onChange={(e) => setDisagreementReasons(e.target.value)}
                        placeholder="Disagreement reasons (comma-separated)"
                        className="field-control flex-1"
                      />
                      <label className="inline-flex items-center gap-1.5">
                        <input type="checkbox" checked={disagreementEscalate} onChange={(e) => setDisagreementEscalate(e.target.checked)} />
                        Escalate
                      </label>
                      <button type="button" disabled={actionLoading} onClick={() => void submitDisagreementRecord()} className="primary-action px-3 py-1.5 text-xs">
                        Record disagreement
                      </button>
                    </div>
                    {result.disagreementRecords?.length ? (
                      <ul className="space-y-1 muted-copy">
                        {result.disagreementRecords.map((d) => (
                          <li key={d.id}>
                            v{d.version}: <strong>{d.clinician_assessment}</strong> — {d.clinician_observation} (Original AI raw score: {String(d.original_model_snapshot?.rawScore ?? 'n/a')})
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                  {actionMessage && <p className="font-medium text-[var(--brand)]">{actionMessage}</p>}
                </div>
              )}

              {activeTab === 'decision_history' && (
                <div className="space-y-4">
                  <DecisionReplayPanel analysisId={analysisId || undefined} />
                  {auditEvents.length > 0 && (
                    <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3 text-xs">
                      <strong>Audit events ({auditEvents.length})</strong>
                      <ul className="mt-1.5 space-y-1 muted-copy">
                        {auditEvents.map((event, index) => (
                          <li key={`${event.event_type}-${event.created_at}-${index}`}>
                            {event.event_type.replaceAll('_', ' ')} · {new Date(event.created_at).toLocaleString()}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <ControlledToolPanel result={result} />
                  <IntegrationStatusPanel />
                  <TrustCenterPanel result={result} />
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      {/* Persistent Limitations Footer */}
      <ClinicalAlert tone="warn" title="Limitations and clinician authority">
        <div className="flex items-start gap-2">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <ul className="list-disc space-y-0.5 pl-4">
            {result.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}
            <li>The clinician retains final authority to accept, question, or reject this assistance.</li>
          </ul>
        </div>
      </ClinicalAlert>
    </div>
  );
}
