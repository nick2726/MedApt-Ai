'use client';

import { Activity, CheckCircle2, CircleAlert, ShieldCheck } from 'lucide-react';
import { NormalizedAnalysisResult } from '@/types';

interface TrustCenterPanelProps {
  result: NormalizedAnalysisResult;
}

function State({ label, value, tone = 'neutral' }: { label: string; value: string; tone?: 'good' | 'warning' | 'neutral' }) {
  const colors = tone === 'good'
    ? 'border-emerald-800/70 bg-emerald-950/20 text-emerald-100'
    : tone === 'warning'
      ? 'border-amber-800/70 bg-amber-950/20 text-amber-100'
      : 'border-slate-700 bg-slate-950/45 text-slate-200';
  return <div className={`rounded-lg border p-3 ${colors}`}><span className="block text-xs uppercase tracking-wide opacity-75">{label}</span><strong className="mt-1 block text-sm">{value}</strong></div>;
}

export default function TrustCenterPanel({ result }: TrustCenterPanelProps) {
  const reviewStatus = typeof result.raw.humanReview?.status === 'string' ? result.raw.humanReview.status : 'not returned';
  const auditCount = typeof result.raw.audit?.eventCount === 'number' ? result.raw.audit.eventCount : null;
  const qualityGood = result.qualityStatus.status === 'passed';
  const evidenceAvailable = result.evidence.status === 'available' && result.evidence.citations.length > 0;

  return (
    <section className="mt-8 surface-card p-5" aria-labelledby="trust-center-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-cyan-300" aria-hidden="true" />
          <div>
            <p className="eyebrow mb-2">Module 7 · professional UX</p>
            <h2 id="trust-center-title" className="text-xl font-semibold text-slate-100">Trust center</h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-300">A compact operational view of what this result can and cannot support. Unavailable capabilities are shown explicitly instead of being represented by optimistic defaults.</p>
          </div>
        </div>
        <Activity className="h-5 w-5 text-cyan-300" aria-hidden="true" />
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <State label="Model provenance" value={`${result.modelName} · ${result.modelVersion}`} />
        <State label="Technical quality" value={result.qualityStatus.status.replace('_', ' ')} tone={qualityGood ? 'good' : 'warning'} />
        <State label="Evidence provider" value={evidenceAvailable ? `${result.evidence.citations.length} citation(s) returned` : 'Unavailable'} tone={evidenceAvailable ? 'good' : 'warning'} />
        <State label="Localization" value={result.localization.status === 'available' ? 'Model overlay returned' : 'Unavailable'} tone={result.localization.status === 'available' ? 'good' : 'warning'} />
        <State label="Human review" value={reviewStatus.replace('_', ' ')} tone={reviewStatus === 'finalized' ? 'good' : 'warning'} />
        <State label="Audit events" value={auditCount === null ? 'Not returned' : `${auditCount} server event(s)`} tone={auditCount === null ? 'warning' : 'neutral'} />
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="flex items-start gap-2 rounded-lg border border-amber-800/70 bg-amber-950/20 p-3 text-sm leading-6 text-amber-100"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Clinical evaluation metrics, fairness conclusions, and calibration claims remain unavailable without valid labelled patient-level data.</div>
        <div className="flex items-start gap-2 rounded-lg border border-cyan-800/70 bg-cyan-950/20 p-3 text-sm leading-6 text-cyan-100"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{result.isDemo ? 'This is a synthetic demo fixture; it is not a live clinical analysis.' : 'This result is marked as live service output; clinician review and server-side finalization remain required.'}</div>
      </div>
    </section>
  );
}
