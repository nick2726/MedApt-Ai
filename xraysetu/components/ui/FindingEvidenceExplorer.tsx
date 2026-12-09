'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, BookOpen, CheckCircle2, ChevronDown, CircleHelp, ExternalLink, Search } from 'lucide-react';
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
  const [evidenceSearch, setEvidenceSearch] = useState('');
  const [orgFilter, setOrgFilter] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const selected = findings.find((finding) => finding.id === selectedId) ?? findings[0];
  const missing = missingContext(result);

  const organizations = useMemo(() => {
    const orgs = new Set<string>();
    result.evidence.citations.forEach((c) => {
      const org = c.publishingOrganization || c.source;
      if (org) orgs.add(org);
    });
    return Array.from(orgs);
  }, [result.evidence.citations]);

  const filteredCitations = useMemo(() => {
    const q = evidenceSearch.trim().toLowerCase();
    return result.evidence.citations.filter((c) => {
      if (orgFilter && (c.publishingOrganization || c.source || '') !== orgFilter) return false;
      if (!q) return true;
      const hay = `${c.documentTitle || c.title || ''} ${c.relevantPassage || ''} ${c.sectionReference || ''} ${c.publishingOrganization || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [result.evidence.citations, evidenceSearch, orgFilter]);

  const submitQuestion = (event: React.FormEvent) => {
    event.preventDefault();
    if (!question.trim()) return;
    setSubmittedQuestion(question.trim());
  };

  return (
    <section className="surface-card p-5" aria-labelledby="finding-evidence-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow mb-1.5">Evidence provenance &amp; citation inspector</p>
          <h2 id="finding-evidence-title" className="text-lg font-semibold">Finding and evidence explorer</h2>
          <p className="mt-1 max-w-3xl text-xs leading-5 muted-copy">
            Inspect model signal provenance separately from retrieved open-access literature. Retrieval scores measure lexical/vector relevance, not clinical certainty.
          </p>
        </div>
        <BookOpen className="h-5 w-5 text-sky-400" aria-hidden="true" />
      </div>

      {findings.length === 0 ? (
        <div className="mt-4 rounded-xl border border-amber-700/80 bg-amber-950/30 p-4 text-sm text-amber-100">
          No finding was returned for inspection. This is not evidence of a normal scan.
        </div>
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)]">
          <div className="space-y-2" role="listbox" aria-label="Returned findings">
            {findings.map((finding) => (
              <button
                key={finding.id}
                type="button"
                role="option"
                aria-selected={selected?.id === finding.id}
                onClick={() => setSelectedId(finding.id)}
                className={`w-full rounded-lg border p-3 text-left transition-colors ${selected?.id === finding.id ? 'border-sky-500/70 bg-sky-950/30' : 'border-[var(--border)] bg-[var(--surface-raised)] hover:border-sky-500/50'}`}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="font-semibold text-sm">{finding.label}</span>
                  <span className="text-sm font-semibold tabular-nums text-sky-400">{Math.round(finding.confidence * 100)}%</span>
                </span>
                <span className="mt-1 block text-xs muted-copy">{sourceLabel(finding)} · {finding.scoreType || 'score type unspecified'}</span>
              </button>
            ))}
          </div>

          {selected && (
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-4">
              <div className="flex items-start gap-2.5">
                {selected.kind === 'image_model' ? <AlertTriangle className="mt-0.5 h-4 w-4 text-sky-400 shrink-0" aria-hidden="true" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />}
                <div>
                  <h3 className="font-semibold text-sm">{selected.label}</h3>
                  <p className="mt-0.5 text-xs muted-copy">{sourceLabel(selected)}. This item is returned assistance, not a verified clinical observation.</p>
                </div>
              </div>

              <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                <div className="rounded bg-[var(--surface-muted)] p-2.5"><dt className="muted-copy">Score type</dt><dd className="mt-0.5 font-medium">{selected.scoreType || 'Not specified'}</dd></div>
                <div className="rounded bg-[var(--surface-muted)] p-2.5"><dt className="muted-copy">Calibration</dt><dd className="mt-0.5 font-medium">{selected.calibrated ? 'Explicitly calibrated' : 'Not calibrated'}</dd></div>
                <div className="rounded bg-[var(--surface-muted)] p-2.5 sm:col-span-2"><dt className="muted-copy">Model provenance</dt><dd className="mt-0.5 font-medium">{result.modelName} · {result.modelVersion}</dd></div>
              </dl>

              <div className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold"><Search className="h-3.5 w-3.5 text-sky-400" />Evidence status ({result.evidence.status.replaceAll('_', ' ')})</h4>
                  {result.evidence.citations.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      <input
                        value={evidenceSearch}
                        onChange={(e) => setEvidenceSearch(e.target.value)}
                        placeholder="Filter citations…"
                        aria-label="Filter retrieved evidence"
                        className="field-control w-36 py-1 text-xs"
                      />
                      {organizations.length > 1 && (
                        <select value={orgFilter} onChange={(e) => setOrgFilter(e.target.value)} aria-label="Filter evidence source" className="field-control w-auto py-1 text-xs">
                          <option value="">All sources</option>
                          {organizations.map((org) => <option key={org} value={org}>{org}</option>)}
                        </select>
                      )}
                    </div>
                  )}
                </div>

                {result.evidence.status === 'available' && filteredCitations.length > 0 ? (
                  <ul className="mt-3 space-y-2.5 text-xs">
                    {filteredCitations.map((citation, index) => {
                      const key = citation.evidenceId || `citation-${index}`;
                      const expanded = Boolean(expandedIds[key]);
                      return (
                        <li key={key} className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <strong className="text-sm">{citation.documentTitle || citation.title || citation.label || citation.source || 'Traceable evidence record returned.'}</strong>
                              <p className="mt-0.5 muted-copy">
                                {citation.publishingOrganization || citation.source} · {citation.sectionReference || 'Overview'}
                                {citation.publicationDate ? ` · ${citation.publicationDate}` : ''}
                                {citation.sourceVersion ? ` · v${citation.sourceVersion}` : ''}
                              </p>
                            </div>
                            {typeof citation.rerankScore === 'number' && (
                              <span className="rounded border border-sky-600/40 bg-sky-950/30 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-sky-300">
                                Relevance {citation.rerankScore.toFixed(2)}
                              </span>
                            )}
                          </div>
                          {citation.relevantPassage && (
                            <p className={`mt-2 leading-5 ${expanded ? '' : 'line-clamp-2'}`}>
                              {citation.relevantPassage}
                            </p>
                          )}
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            {citation.relevantPassage && (
                              <button
                                type="button"
                                onClick={() => setExpandedIds((prev) => ({ ...prev, [key]: !expanded }))}
                                className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                              >
                                <ChevronDown className={`h-3 w-3 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                                {expanded ? 'Collapse passage' : 'Expand passage'}
                              </button>
                            )}
                            {(citation.sourceUrl || citation.url) && (
                              <a href={citation.sourceUrl || citation.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sky-400 hover:underline">
                                {citation.doi ? `DOI / Source (${citation.doi})` : 'Source URL'} <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                          {citation.applicabilityLimitations && (
                            <p className="mt-1.5 text-[11px] muted-copy">{citation.applicabilityLimitations}</p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs leading-5 text-amber-200">{result.evidence.message || 'No approved traceable evidence provider returned citations. Do not infer support or contradiction from this screen.'}</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-4 rounded-lg border border-amber-700/70 bg-amber-950/20 p-3 text-xs">
        <h3 className="flex items-center gap-1.5 font-semibold text-amber-200"><AlertTriangle className="h-3.5 w-3.5" />Missing context and unresolved limitations</h3>
        <ul className="mt-1.5 space-y-1 leading-5 text-amber-100/90">
          {missing.map((item) => <li key={item}>{item}</li>)}
          {result.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}
        </ul>
      </div>

      <EvidenceConflictEngine result={result} />

      <form onSubmit={submitQuestion} className="mt-4" aria-label="Ask about selected finding">
        <label htmlFor="finding-question" className="flex items-center gap-1.5 text-xs font-semibold"><CircleHelp className="h-3.5 w-3.5 text-sky-400" />Question about this finding</label>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <input id="finding-question" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="For example: what supports this returned signal?" className="field-control flex-1" />
          <button type="submit" className="primary-action whitespace-nowrap px-4 py-2 text-xs">Inspect evidence</button>
        </div>
        {submittedQuestion && (
          <div className="mt-2 rounded-lg border border-sky-700/70 bg-sky-950/25 p-3 text-xs text-sky-100" role="status">
            <strong>Question captured in this session:</strong> {submittedQuestion}
            {result.evidence.status === 'available' && result.evidence.citations.length > 0 ? (
              <p className="mt-1 opacity-90">
                Matched {result.evidence.citations.length} retrieved allowlisted passage(s) above; use the Case Copilot for question-specific synthesis.
              </p>
            ) : (
              <p className="mt-1 opacity-90">An evidence-grounded answer is unavailable until an approved evidence provider returns citations. No answer has been invented.</p>
            )}
          </div>
        )}
      </form>
    </section>
  );
}
