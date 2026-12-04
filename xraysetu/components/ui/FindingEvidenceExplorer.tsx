'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, BookOpen, CheckCircle2, CircleHelp, Search } from 'lucide-react';
import { NormalizedAnalysisResult, Prediction } from '@/types';
import EvidenceConflictEngine from './EvidenceConflictEngine';

interface FindingEvidenceExplorerProps {
  result: NormalizedAnalysisResult;
}

type Finding = Prediction & { id: string; kind: 'image_model' | 'clinical_heuristic' };

function sourceLabel(finding: Finding): string {
  if (finding.kind === 'clinical_heuristic') return 'Clinical heuristic';
  if (finding.source === 'demo_fixture') return 'Synthetic demo fixture';
  return 'Image model suggestion';
}

function missingContext(result: NormalizedAnalysisResult): string[] {
  const missing: string[] = [];
  if (result.age === undefined) missing.push('Patient age was not returned with this analysis.');
  if (!result.derivedSymptoms) missing.push('Structured symptom context was not returned with this analysis.');
  if (!result.raw.vitals && !result.raw.patientVitals) missing.push('Structured vital-sign context was not returned with this analysis.');
  return missing;
}

export default function FindingEvidenceExplorer({ result }: FindingEvidenceExplorerProps) {
  const findings = useMemo<Finding[]>(() => [
    ...result.predictions.map((finding, index) => ({ ...finding, id: `image-${index}-${finding.label}`, kind: 'image_model' as const })),
    ...result.clinicalHeuristicPredictions.map((finding, index) => ({ ...finding, id: `heuristic-${index}-${finding.label}`, kind: 'clinical_heuristic' as const })),
  ], [result.predictions, result.clinicalHeuristicPredictions]);
  const [selectedId, setSelectedId] = useState(findings[0]?.id ?? '');
  const [question, setQuestion] = useState('');
  const [submittedQuestion, setSubmittedQuestion] = useState('');
  const selected = findings.find((finding) => finding.id === selectedId) ?? findings[0];
  const missing = missingContext(result);

  const submitQuestion = (event: React.FormEvent) => {
    event.preventDefault();
    if (!question.trim()) return;
    setSubmittedQuestion(question.trim());
  };

  return (
    <section className="surface-card p-5" aria-labelledby="finding-evidence-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow mb-2">Interactive inspection</p>
          <h2 id="finding-evidence-title" className="text-xl font-semibold text-slate-100">Finding and evidence explorer</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-300">
            Inspect the provenance of each returned signal before deciding whether it is clinically useful. A suggestion is not a verified observation or diagnosis.
          </p>
        </div>
        <BookOpen className="h-5 w-5 text-cyan-300" aria-hidden="true" />
      </div>

      {findings.length === 0 ? (
        <div className="mt-5 rounded-xl border border-amber-800/80 bg-amber-950/30 p-4 text-sm text-amber-100">
          No finding was returned for inspection. This is not evidence of a normal scan.
        </div>
      ) : (
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div className="space-y-2" role="listbox" aria-label="Returned findings">
            {findings.map((finding) => (
              <button
                key={finding.id}
                type="button"
                role="option"
                aria-selected={selected?.id === finding.id}
                onClick={() => setSelectedId(finding.id)}
                className={`w-full rounded-xl border p-3 text-left transition-colors ${selected?.id === finding.id ? 'border-cyan-400/70 bg-cyan-950/40' : 'border-slate-700 bg-slate-900/60 hover:border-slate-500'}`}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="font-semibold text-slate-100">{finding.label}</span>
                  <span className="text-sm font-semibold text-cyan-200">{Math.round(finding.confidence * 100)}%</span>
                </span>
                <span className="mt-1 block text-xs text-slate-400">{sourceLabel(finding)} · {finding.scoreType || 'score type unspecified'}</span>
              </button>
            ))}
          </div>

          {selected && (
            <div className="rounded-xl border border-slate-700 bg-slate-900/50 p-4">
              <div className="flex items-start gap-3">
                {selected.kind === 'image_model' ? <AlertTriangle className="mt-0.5 h-5 w-5 text-cyan-300" aria-hidden="true" /> : <CheckCircle2 className="mt-0.5 h-5 w-5 text-amber-300" aria-hidden="true" />}
                <div>
                  <h3 className="font-semibold text-slate-100">{selected.label}</h3>
                  <p className="mt-1 text-sm text-slate-300">{sourceLabel(selected)}. This item is returned assistance, not a verified clinical observation.</p>
                </div>
              </div>

              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <div className="rounded-lg bg-slate-950/70 p-3"><dt className="text-slate-400">Score type</dt><dd className="mt-1 font-medium text-slate-100">{selected.scoreType || 'Not specified'}</dd></div>
                <div className="rounded-lg bg-slate-950/70 p-3"><dt className="text-slate-400">Calibration</dt><dd className="mt-1 font-medium text-slate-100">{selected.calibrated ? 'Explicitly calibrated' : 'Not calibrated'}</dd></div>
                <div className="rounded-lg bg-slate-950/70 p-3 sm:col-span-2"><dt className="text-slate-400">Model provenance</dt><dd className="mt-1 font-medium text-slate-100">{result.modelName} · {result.modelVersion}</dd></div>
              </dl>

              <div className="mt-4 rounded-lg border border-slate-700 bg-slate-950/60 p-3">
                <h4 className="flex items-center gap-2 text-sm font-semibold text-slate-100"><Search className="h-4 w-4 text-cyan-300" />Evidence status</h4>
                {result.evidence.status === 'available' && result.evidence.citations.length > 0 ? (
                  <ul className="mt-2 space-y-2 text-sm text-slate-300">
                    {result.evidence.citations.map((citation, index) => <li key={`citation-${index}`} className="border-l-2 border-cyan-400/70 pl-3">{citation.title || citation.label || citation.source || 'Traceable evidence record returned.'}</li>)}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm leading-6 text-amber-100">{result.evidence.message || 'No approved traceable evidence provider returned citations. Do not infer support or contradiction from this screen.'}</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-5 rounded-xl border border-amber-800/70 bg-amber-950/20 p-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-100"><AlertTriangle className="h-4 w-4" />Missing context and unresolved limitations</h3>
        <ul className="mt-2 space-y-1 text-sm leading-6 text-amber-100/90">
          {missing.map((item) => <li key={item}>{item}</li>)}
          {result.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}
        </ul>
      </div>

      <EvidenceConflictEngine result={result} />

      <form onSubmit={submitQuestion} className="mt-5" aria-label="Ask about selected finding">
        <label htmlFor="finding-question" className="flex items-center gap-2 text-sm font-semibold text-slate-200"><CircleHelp className="h-4 w-4 text-cyan-300" />Question about this finding</label>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <input id="finding-question" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="For example: what supports this returned signal?" className="field-control flex-1" />
          <button type="submit" className="primary-action whitespace-nowrap px-4 py-2">Inspect evidence</button>
        </div>
        {submittedQuestion && (
          <div className="mt-3 rounded-lg border border-cyan-800/70 bg-cyan-950/25 p-3 text-sm text-cyan-100" role="status">
            <strong>Question captured in this session:</strong> {submittedQuestion}
            <p className="mt-1 text-cyan-100/80">An evidence-grounded answer is unavailable until an approved evidence provider is configured. No answer has been invented.</p>
          </div>
        )}
      </form>
    </section>
  );
}
