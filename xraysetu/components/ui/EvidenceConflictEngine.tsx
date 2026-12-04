'use client';

import { useMemo, useState } from 'react';
import { AlertOctagon, CheckCircle2, CircleDashed, Info } from 'lucide-react';
import { NormalizedAnalysisResult } from '@/types';
import { assessEvidenceConflicts, conflictSummary } from '@/utils/evidenceConflict';

interface EvidenceConflictEngineProps {
  result: NormalizedAnalysisResult;
}

const statusCopy = {
  conflict: {
    label: 'Explicit conflict',
    className: 'border-red-800/80 bg-red-950/30 text-red-100',
    Icon: AlertOctagon,
  },
  support: {
    label: 'Explicit support',
    className: 'border-emerald-800/80 bg-emerald-950/25 text-emerald-100',
    Icon: CheckCircle2,
  },
  not_assessable: {
    label: 'Not assessable',
    className: 'border-slate-700 bg-slate-950/50 text-slate-200',
    Icon: CircleDashed,
  },
} as const;

export default function EvidenceConflictEngine({ result }: EvidenceConflictEngineProps) {
  const assessments = useMemo(() => assessEvidenceConflicts(result), [result]);
  const summary = useMemo(() => conflictSummary(assessments), [assessments]);
  const [selectedId, setSelectedId] = useState(assessments[0]?.id ?? '');
  const selected = assessments.find((assessment) => assessment.id === selectedId) ?? assessments[0];
  const providerUnavailable = result.evidence.status !== 'available' || result.evidence.citations.length === 0;

  return (
    <section className="mt-5 rounded-xl border border-slate-700 bg-slate-950/40 p-4" aria-labelledby="evidence-conflict-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="eyebrow mb-2">Module 2 · deterministic comparison</p>
          <h3 id="evidence-conflict-title" className="text-lg font-semibold text-slate-100">Evidence conflict engine</h3>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-300">
            This panel compares only explicit provider relations. It never infers contradiction from a score, label wording, or missing citation.
          </p>
        </div>
        <Info className="h-5 w-5 shrink-0 text-cyan-300" aria-hidden="true" />
      </div>

      {providerUnavailable && (
        <div className="mt-4 rounded-lg border border-amber-800/70 bg-amber-950/25 p-3 text-sm leading-6 text-amber-100" role="status">
          Conflict assessment is limited because no approved evidence provider returned finding-linked citations with explicit relations. No conflict or support is being inferred.
        </div>
      )}

      {assessments.length === 0 ? (
        <div className="mt-4 rounded-lg border border-slate-700 bg-slate-900/50 p-3 text-sm text-slate-300">
          No returned findings are available for conflict assessment.
        </div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs sm:max-w-md">
            <div className="rounded-lg border border-red-900/70 bg-red-950/20 p-2"><strong className="block text-lg text-red-200">{summary.conflict}</strong><span className="text-red-100/80">conflict</span></div>
            <div className="rounded-lg border border-emerald-900/70 bg-emerald-950/20 p-2"><strong className="block text-lg text-emerald-200">{summary.support}</strong><span className="text-emerald-100/80">support</span></div>
            <div className="rounded-lg border border-slate-700 bg-slate-900/50 p-2"><strong className="block text-lg text-slate-200">{summary.not_assessable}</strong><span className="text-slate-400">not assessable</span></div>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <div className="space-y-2" role="listbox" aria-label="Evidence conflict assessments">
              {assessments.map((assessment) => {
                const copy = statusCopy[assessment.status];
                return (
                  <button
                    key={assessment.id}
                    type="button"
                    role="option"
                    aria-selected={selected?.id === assessment.id}
                    onClick={() => setSelectedId(assessment.id)}
                    className={`w-full rounded-lg border p-3 text-left transition-colors ${selected?.id === assessment.id ? 'border-cyan-400/70 bg-cyan-950/30' : 'border-slate-700 bg-slate-900/50 hover:border-slate-500'}`}
                  >
                    <span className="block font-semibold text-slate-100">{assessment.findingLabel}</span>
                    <span className="mt-1 block text-xs text-slate-400">{copy.label}</span>
                  </button>
                );
              })}
            </div>

            {selected && (() => {
              const copy = statusCopy[selected.status];
              const Icon = copy.Icon;
              return (
                <div className={`rounded-lg border p-4 ${copy.className}`}>
                  <div className="flex items-start gap-3">
                    <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide opacity-80">{copy.label}</p>
                      <h4 className="mt-1 font-semibold">{selected.findingLabel}</h4>
                      <p className="mt-2 text-sm leading-6">{selected.summary}</p>
                    </div>
                  </div>
                  {selected.sources.length > 0 && <p className="mt-3 text-xs opacity-80">Sources: {selected.sources.join(' · ')}</p>}
                  {selected.citations.length > 0 && (
                    <ul className="mt-3 space-y-2 text-sm">
                      {selected.citations.map((citation, index) => (
                        <li key={`${citation.id ?? citation.title ?? 'evidence'}-${index}`} className="border-l-2 border-current/50 pl-3">
                          <strong>{citation.title ?? citation.label ?? citation.source ?? 'Returned evidence record'}</strong>
                          {citation.summary && <span className="mt-1 block opacity-90">{citation.summary}</span>}
                          {citation.relation && <span className="mt-1 block text-xs uppercase tracking-wide opacity-75">Relation: {citation.relation}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })()}
          </div>
        </>
      )}
    </section>
  );
}
