'use client';

import { useState } from 'react';
import { Clock, Download, History, ShieldCheck } from 'lucide-react';
import { apiRequest } from '@/utils/apiClient';

interface ReplayData {
  analysisId: string;
  auditChainIntegrity: { valid: boolean; eventCount?: number };
  modelGovernance: {
    modelId: string;
    modelName: string;
    modelVersion: string;
    preprocessingVersion: string;
    contextPolicyVersion: string;
    explanationVersion: string;
  };
  evidenceRetrievedIds: string[];
  clinicianCollaboration: {
    humanReviewStatus: string;
    reviewAgreement: string;
    copilotTurnCount: number;
    disagreementCount: number;
  };
  timeline: Array<{
    sequence: number;
    eventId: string;
    eventType: string;
    actor: string;
    details: Record<string, any>;
    eventHash?: string;
    timestamp: string;
  }>;
  policyNotice: string;
}

type FilterKind = 'all' | 'system' | 'rag' | 'clinician';

export default function DecisionReplayPanel({ analysisId }: { analysisId?: string }) {
  const [replay, setReplay] = useState<ReplayData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterKind>('all');
  const [expandedSeq, setExpandedSeq] = useState<Record<number, boolean>>({});

  if (!analysisId) return null;

  const loadReplay = async () => {
    setLoading(true);
    setError(null);
    const res = await apiRequest<ReplayData>({
      endpoint: `/api/analyses/${analysisId}/replay`,
      method: 'GET',
      requiresAuth: true,
      retries: 0,
    });
    setLoading(false);
    if (res.error || !res.data) {
      setError(res.error?.message || 'Unable to reconstruct decision replay.');
      return;
    }
    setReplay(res.data);
  };

  const exportAuditJson = () => {
    if (!replay) return;
    const blob = new Blob([JSON.stringify(replay, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `decision-replay-${replay.analysisId.slice(0, 8)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const filteredTimeline = (replay?.timeline || []).filter((step) => {
    if (filter === 'all') return true;
    if (filter === 'system') return ['analysis_created', 'quality_warning', 'quality_override', 'context_mode_switched', 'analysis_error'].includes(step.eventType);
    if (filter === 'rag') return ['rag_evidence_retrieved', 'explanation_generated', 'guardrail_checked', 'copilot_query', 'mcp_tool_invoked'].includes(step.eventType);
    return !['analysis_created', 'quality_warning', 'context_mode_switched', 'rag_evidence_retrieved', 'explanation_generated', 'guardrail_checked'].includes(step.eventType);
  });

  return (
    <section className="surface-card p-5" aria-labelledby="decision-replay-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <History className="mt-0.5 h-5 w-5 text-sky-400" aria-hidden="true" />
          <div>
            <p className="eyebrow mb-1">Observable Audit &amp; Orchestration Trace</p>
            <h2 id="decision-replay-title" className="text-lg font-semibold">Decision replay timeline</h2>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {replay && (
            <button type="button" onClick={exportAuditJson} className="secondary-action px-3 py-1.5 text-xs">
              <Download className="mr-1 h-3.5 w-3.5" />Export JSON
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadReplay()}
            disabled={loading}
            className="primary-action px-3 py-1.5 text-xs"
          >
            {loading ? 'Reconstructing…' : replay ? 'Refresh replay' : 'Load decision replay'}
          </button>
        </div>
      </div>

      {error && <p className="mt-3 text-xs text-rose-400">{error}</p>}

      {replay && (
        <div className="mt-4 space-y-4">
          <div className="grid gap-3 text-xs sm:grid-cols-3">
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3">
              <span className="muted-copy">Audit chain</span>
              <p className="mt-1 flex items-center gap-1 font-semibold text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                {replay.auditChainIntegrity.valid ? 'Verified' : 'Mismatch'} ({replay.auditChainIntegrity.eventCount ?? replay.timeline.length} events)
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3">
              <span className="muted-copy">Policy / Explanation versions</span>
              <p className="mt-1 font-semibold">
                {replay.modelGovernance.contextPolicyVersion} · {replay.modelGovernance.explanationVersion}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3">
              <span className="muted-copy">Evidence &amp; Disagreements</span>
              <p className="mt-1 font-semibold">
                {replay.evidenceRetrievedIds.length} cited · {replay.clinicianCollaboration.disagreementCount} dispute(s) · {replay.clinicianCollaboration.copilotTurnCount} Q&amp;A turn(s)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 text-xs" role="group" aria-label="Filter replay timeline">
            {([
              ['all', 'All events'],
              ['system', 'System & Quality'],
              ['rag', 'RAG, Copilot & Guardrails'],
              ['clinician', 'Clinician Review'],
            ] as Array<[FilterKind, string]>).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-md border px-2.5 py-1 font-medium ${filter === key ? 'border-sky-500 bg-sky-950/40 text-sky-300' : 'border-[var(--border)] muted-copy'}`}
              >
                {label}
              </button>
            ))}
          </div>

          <ol className="space-y-2 border-l border-[var(--border)] pl-4">
            {filteredTimeline.map((step) => {
              const isOpen = Boolean(expandedSeq[step.sequence]);
              return (
                <li key={step.eventId} className="relative rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-sky-400">#{step.sequence} {step.eventType.replaceAll('_', ' ')}</strong>
                    <div className="flex items-center gap-2 muted-copy">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {new Date(step.timestamp).toLocaleString()} · actor: {step.actor}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandedSeq((prev) => ({ ...prev, [step.sequence]: !isOpen }))}
                        className="underline text-sky-400"
                      >
                        {isOpen ? 'Hide payload' : 'Details'}
                      </button>
                    </div>
                  </div>
                  {isOpen && Object.keys(step.details || {}).length > 0 && (
                    <pre className="mt-2 overflow-x-auto rounded bg-slate-950 p-2 text-[11px] text-slate-300">{JSON.stringify(step.details, null, 2)}</pre>
                  )}
                </li>
              );
            })}
          </ol>

          <p className="text-[11px] muted-copy">{replay.policyNotice}</p>
        </div>
      )}
    </section>
  );
}
