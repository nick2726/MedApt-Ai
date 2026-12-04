'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Download, Info, ShieldAlert } from 'lucide-react';
import jsPDF from 'jspdf';
import ProtectedRoute from '@/components/ProtectedRoute';
import HeatmapViewer from '@/components/ui/HeatmapViewer';
import FindingEvidenceExplorer from '@/components/ui/FindingEvidenceExplorer';
import AssistancePreferences from '@/components/ui/AssistancePreferences';
import AdaptiveAssistancePanel from '@/components/ui/AdaptiveAssistancePanel';
import ClinicalCopilot from '@/components/ui/ClinicalCopilot';
import ExplainabilityPanel from '@/components/ui/ExplainabilityPanel';
import ControlledToolPanel from '@/components/ui/ControlledToolPanel';
import TrustCenterPanel from '@/components/ui/TrustCenterPanel';
import IntegrationStatusPanel from '@/components/ui/IntegrationStatusPanel';
import { AssistanceContext, DEFAULT_ASSISTANCE_CONTEXT, NormalizedAnalysisResult } from '@/types';
import { contextFromStorage, normalizeAnalysisResult } from '@/utils/analysisAdapter';
import { apiRequest } from '@/utils/apiClient';

const modeLabels = { quick: 'Quick', evidence: 'Evidence', explain: 'Explain' } as const;

function scoreLabel(scoreType?: string) {
  if (scoreType === 'calibrated_probability') return 'Calibrated probability';
  if (scoreType === 'demo_fixture_score') return 'Demo fixture score';
  if (scoreType === 'heuristic_score') return 'Uncalibrated heuristic score';
  if (scoreType === 'uncalibrated_model_score') return 'Uncalibrated model score';
  return 'Score; calibration not specified';
}

function ContextSummary({ context }: { context: AssistanceContext }) {
  return (
    <div className="flex flex-wrap gap-2 text-xs text-gray-600 dark:text-gray-300">
      <span className="rounded-full bg-gray-100 px-2.5 py-1 dark:bg-gray-700">{context.clinicalSetting}</span>
      <span className="rounded-full bg-gray-100 px-2.5 py-1 dark:bg-gray-700">{context.clinicalTask.replace('_', ' ')}</span>
      <span className="rounded-full bg-gray-100 px-2.5 py-1 dark:bg-gray-700">{context.urgency}</span>
    </div>
  );
}

function AnalysisStatusNotice({ result }: { result: NormalizedAnalysisResult }) {
  if (result.status === 'complete') return null;
  const indeterminate = result.status === 'indeterminate';
  return (
    <div className={`mb-6 rounded-lg border p-4 ${indeterminate ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100' : 'border-gray-300 bg-gray-50 text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100'}`} role="status">
      <strong>{indeterminate ? 'Indeterminate — clinician review required.' : `Analysis status: ${result.status.replace('_', ' ')}`}</strong>
      {result.statusReason && <p className="mt-1 text-sm">{result.statusReason}</p>}
      {indeterminate && <p className="mt-1 text-sm">No reliable conclusion is displayed, and this state does not indicate a normal or negative result.</p>}
    </div>
  );
}

function QualityStatus({ result }: { result: NormalizedAnalysisResult }) {
  const colors = result.qualityStatus.status === 'passed'
    ? 'border-green-200 bg-green-50 text-green-900 dark:border-green-900 dark:bg-green-950/30 dark:text-green-100'
    : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100';
  return (
    <div className={`rounded-lg border p-4 ${colors}`}>
      <div className="font-semibold">Scan quality: {result.qualityStatus.status.replace('_', ' ')}</div>
      <p className="mt-1 text-sm">{result.qualityStatus.message}</p>
      {result.qualityStatus.reasons?.length ? <ul className="mt-2 list-disc pl-5 text-sm">{result.qualityStatus.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul> : null}
      {result.qualityStatus.checks && <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">{Object.entries(result.qualityStatus.checks).map(([check, value]) => <div key={check} className="rounded border border-current/20 p-2"><span className="block capitalize">{check.replace(/([A-Z])/g, ' $1')}</span><strong>{String(value).replace('_', ' ')}</strong></div>)}</div>}
    </div>
  );
}

export default function ResultPage() {
  const [result, setResult] = useState<NormalizedAnalysisResult | null>(null);
  const [context, setContext] = useState<AssistanceContext>({ ...DEFAULT_ASSISTANCE_CONTEXT });
  const [originalImageUrl, setOriginalImageUrl] = useState('');
  const [mode, setMode] = useState<'quick' | 'evidence' | 'explain'>('quick');
  const [isLoading, setIsLoading] = useState(true);
  const [isDownloading, setIsDownloading] = useState(false);
  const [reviewReason, setReviewReason] = useState('');
  const [correctedFinding, setCorrectedFinding] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [reviewStatus, setReviewStatus] = useState('unreviewed');
  const [auditEvents, setAuditEvents] = useState<Array<{ event_type: string; created_at: string }>>([]);
  const router = useRouter();

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem('xrayResult');
      const storedImage = sessionStorage.getItem('originalImageUrl');
      const storedContext = contextFromStorage(sessionStorage.getItem('assistanceContext'));
      if (!stored || !storedImage) throw new Error('No analysis results found');
      const parsed = JSON.parse(stored);
      const raw = parsed?.data ?? parsed;
      const normalized = normalizeAnalysisResult(raw, storedContext);
      setContext(normalized.assistanceContext);
      setMode(normalized.assistanceContext.assistanceMode);
      setResult(normalized);
      setReviewStatus(typeof raw?.humanReview?.status === 'string' ? raw.humanReview.status : 'unreviewed');
      setAuditEvents(Array.isArray(raw?.audit?.events) ? raw.audit.events : []);
      setOriginalImageUrl(storedImage);
    } catch (error) {
      console.error('Failed to load results:', error);
      router.push('/analyze');
    } finally {
      setIsLoading(false);
    }
  }, [router]);

  const updateContext = (next: AssistanceContext) => {
    setContext(next);
    setMode(next.assistanceMode);
    try { sessionStorage.setItem('assistanceContext', JSON.stringify(next)); } catch { /* storage is optional */ }
  };

  const handleDownloadReport = async () => {
    if (!result) return;
    setIsDownloading(true);
    try {
      const doc = new jsPDF();
      doc.setFontSize(18);
      doc.text('X-Ray Analysis Report', 20, 20);
      doc.setFontSize(10);
      doc.text(`Generated: ${new Date().toLocaleString()}`, 20, 28);
      doc.text(`Model: ${result.modelName} (${result.modelVersion})`, 20, 36);
      let y = 50;
      result.predictions.slice(0, 5).forEach((prediction) => {
        doc.text(`${prediction.label}: ${(prediction.confidence * 100).toFixed(1)}% — ${scoreLabel(prediction.scoreType)}`, 20, y);
        y += 8;
      });
      doc.text(`Quality: ${result.qualityStatus.message}`, 20, y + 6);
      doc.text('Localization: unavailable unless a model-provided overlay is returned.', 20, y + 14);
      doc.text('This report is decision support only. Clinician review remains final.', 20, y + 28);
      doc.save(`xray-analysis-${new Date().toISOString().slice(0, 10)}.pdf`);
    } finally {
      setIsDownloading(false);
    }
  };

  const submitReviewAction = async (action: 'quality_override' | 'question' | 'accept' | 'reject' | 'correct' | 'finalize') => {
    const analysisId = result?.raw?.analysisId;
    if (!analysisId) {
      setActionMessage('Human-review actions require a live server analysis record; demo results are not persisted.');
      return;
    }
    if ((action === 'quality_override' || action === 'question' || action === 'reject' || action === 'correct') && !reviewReason.trim()) {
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
        final_decision: action === 'finalize' ? { decision: correctedFinding.trim() || top?.label || 'Reviewed' } : undefined,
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
      setResult((previous) => previous ? {
        ...previous,
        qualityStatus: {
          ...previous.qualityStatus,
          status: 'passed',
          message: 'Quality warning overridden by clinician; technical checks remain non-clinical.',
        },
      } : previous);
    }
    setActionMessage(`Review action recorded: ${action}.`);
  };

  if (isLoading) return <ProtectedRoute><div className="flex min-h-[60vh] items-center justify-center">Loading analysis…</div></ProtectedRoute>;
  if (!result) return <ProtectedRoute><div className="mx-auto max-w-5xl px-4 py-8 text-center"><h1 className="text-2xl font-bold">No results found</h1><Link className="mt-4 inline-flex items-center text-blue-600" href="/analyze"><ArrowLeft className="mr-2 h-4 w-4" />Go to analysis</Link></div></ProtectedRoute>;

  const top = result.status === 'indeterminate' ? null : result.topPrediction;
  const currentMode = mode === 'quick' || mode === 'evidence' || mode === 'explain' ? mode : 'quick';

  return (
    <ProtectedRoute>
      <div className="mx-auto max-w-6xl px-4 py-8">
        {result.isDemo && <div className="mb-6 rounded-lg border border-orange-300 bg-orange-50 p-4 text-orange-900 dark:border-orange-800 dark:bg-orange-950/30 dark:text-orange-100"><strong>Demo mode:</strong> {result.demoNotice || 'Synthetic content is shown for interface demonstration only.'}</div>}
        <AnalysisStatusNotice result={result} />
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div><h1 className="text-3xl font-bold">X-Ray Analysis Results</h1><p className="mt-2 text-gray-600 dark:text-gray-400">Context-adaptive presentation of the same returned analysis.</p><ContextSummary context={context} /></div>
          <div className="flex gap-3"><Link href="/analyze" className="inline-flex items-center rounded-md bg-gray-200 px-4 py-2 dark:bg-gray-700"><ArrowLeft className="mr-2 h-4 w-4" />New analysis</Link><button type="button" onClick={handleDownloadReport} disabled={isDownloading} className="inline-flex items-center rounded-md bg-blue-600 px-4 py-2 text-white disabled:opacity-50"><Download className="mr-2 h-4 w-4" />{isDownloading ? 'Generating…' : 'Download report'}</button></div>
        </div>

        <div className="mb-8"><AssistancePreferences value={context} onChange={updateContext} compact /></div>

        <div className="mb-6 flex rounded-lg border border-gray-200 bg-white p-1 dark:border-gray-700 dark:bg-gray-800" role="tablist" aria-label="Result presentation mode">
          {(Object.keys(modeLabels) as Array<keyof typeof modeLabels>).map((tab) => <button key={tab} type="button" role="tab" aria-selected={currentMode === tab} onClick={() => setMode(tab)} className={`flex-1 rounded-md px-4 py-2 text-sm font-medium ${currentMode === tab ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700'}`}>{modeLabels[tab]}</button>)}
        </div>

        <div className="grid gap-8 md:grid-cols-2">
          <div><h2 className="mb-4 text-xl font-semibold">X-Ray image</h2><HeatmapViewer originalImageUrl={originalImageUrl} heatmapUrl={result.localization.heatmapUrl} regions={result.localization.regions} className="aspect-square w-full" /><p className="mt-2 text-sm text-gray-500">{result.localization.status === 'available' ? 'Model-provided localization available.' : 'Localization unavailable; no synthetic overlay is generated.'}</p></div>
          <div className="space-y-5">
            {top ? <div className="rounded-xl bg-white p-6 shadow-lg dark:bg-gray-800"><div className="flex items-start gap-3"><ShieldAlert className="mt-1 h-6 w-6 text-blue-500" /><div><h2 className="text-2xl font-bold">{top.label}</h2><p className="mt-1 text-sm text-gray-500">{scoreLabel(top.scoreType)} · {top.source || 'unknown source'}</p></div></div><div className="mt-5"><div className="flex justify-between text-sm"><span>Returned score</span><strong>{Math.round(top.confidence * 100)}%</strong></div><div className="mt-2 h-2 rounded-full bg-gray-200 dark:bg-gray-700"><div className="h-2 rounded-full bg-blue-600" style={{ width: `${top.confidence * 100}%` }} /></div></div></div> : <div className="rounded-lg border p-4">No prediction was returned.</div>}
            <QualityStatus result={result} />
          </div>
        </div>

        <div className="mt-8 rounded-xl bg-white p-6 shadow-lg dark:bg-gray-800">
          {currentMode === 'quick' && <div><h2 className="text-xl font-semibold">Quick view</h2><p className="mt-2 text-gray-600 dark:text-gray-300">Review the returned top signal, score type, scan-quality status, and whether localization is available before making an independent clinical assessment.</p></div>}
          {currentMode === 'evidence' && <div><h2 className="text-xl font-semibold">Evidence view</h2><p className="mt-2 text-gray-600 dark:text-gray-300">Select a returned finding below to inspect its provenance, score type, available citations, missing context, and unresolved limitations.</p></div>}
          {currentMode === 'explain' && <div><h2 className="text-xl font-semibold">Explain view</h2><p className="mt-2 text-gray-600 dark:text-gray-300">This presentation is configured for <strong>{context.clinicalTask.replace('_', ' ')}</strong> in a <strong>{context.clinicalSetting}</strong> setting with <strong>{context.urgency}</strong> urgency. These preferences change explanation detail only; they do not alter the analysis.</p><div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm dark:border-blue-900 dark:bg-blue-950/30"><div className="flex gap-2"><Info className="h-5 w-5 shrink-0" />{result.sourceNotes.map((note) => <span key={note}>{note}</span>)}</div></div></div>}
          <AdaptiveAssistancePanel context={context} />
        </div>

        {currentMode === 'explain' && <ExplainabilityPanel result={result} />}
        {currentMode === 'evidence' && <div className="mt-8"><FindingEvidenceExplorer result={result} /></div>}
        <ClinicalCopilot result={result} />
        <ControlledToolPanel result={result} />
        <IntegrationStatusPanel />
        <TrustCenterPanel result={result} />

        <section className="mt-8 rounded-xl border border-blue-200 bg-blue-50 p-5 dark:border-blue-900 dark:bg-blue-950/30" aria-labelledby="human-review-title">
          <h2 id="human-review-title" className="font-semibold">Human review and final decision</h2>
          <p className="mt-1 text-sm">The AI output is not the final diagnosis. Record whether you accept, question, reject, or correct the returned signal.</p>
          <p className="mt-2 text-sm font-medium">Persisted review status: {reviewStatus.replace('_', ' ')}</p>
          <textarea value={reviewReason} onChange={(event) => setReviewReason(event.target.value)} placeholder="Reason or review comment (required for quality override, question, reject, and correct)" className="mt-4 min-h-20 w-full rounded-md border border-blue-200 bg-white p-3 text-sm dark:border-blue-800 dark:bg-gray-800" />
          <input value={correctedFinding} onChange={(event) => setCorrectedFinding(event.target.value)} placeholder="Corrected finding or final decision (for correct/finalize)" className="mt-3 w-full rounded-md border border-blue-200 bg-white p-3 text-sm dark:border-blue-800 dark:bg-gray-800" />
          <div className="mt-4 flex flex-wrap gap-2">
            {result.qualityStatus.status === 'needs_review' && <button type="button" disabled={actionLoading} onClick={() => submitReviewAction('quality_override')} className="rounded-md border border-amber-400 px-3 py-2 text-sm font-medium hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700 dark:hover:bg-amber-900/50">Override quality warning</button>}
            {(['question', 'accept', 'reject', 'correct', 'finalize'] as const).map((action) => <button key={action} type="button" disabled={actionLoading} onClick={() => submitReviewAction(action)} className="rounded-md border border-blue-300 px-3 py-2 text-sm font-medium capitalize hover:bg-blue-100 disabled:opacity-50 dark:border-blue-700 dark:hover:bg-blue-900/50">{action}</button>)}
          </div>
          {auditEvents.length > 0 && <div className="mt-4 border-t border-blue-200 pt-3 text-xs"><strong>Audit history</strong><ul className="mt-2 space-y-1">{auditEvents.map((event, index) => <li key={`${event.event_type}-${event.created_at}-${index}`}>{event.event_type.replace('_', ' ')} · {new Date(event.created_at).toLocaleString()}</li>)}</ul></div>}
          {actionMessage && <p className="mt-3 text-sm font-medium">{actionMessage}</p>}
        </section>

        <div className="mt-8 rounded-lg border border-amber-200 bg-amber-50 p-5 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100"><h2 className="font-semibold">Limitations and clinician authority</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{result.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}<li>The clinician retains final authority to accept, question, or reject this assistance.</li></ul></div>
      </div>
    </ProtectedRoute>
  );
}
