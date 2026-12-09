'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { Bot, Check, Copy, ExternalLink, LockKeyhole, RotateCcw, Send, ShieldAlert, ShieldCheck, Square } from 'lucide-react';
import { NormalizedAnalysisResult } from '@/types';
import { apiRequest } from '@/utils/apiClient';
import { answerCopilotQuestion, CopilotResponse } from '@/utils/clinicalCopilot';

interface ClinicalCopilotProps {
  result: NormalizedAnalysisResult;
}

interface BackendTurn {
  turnId: string;
  turnIndex: number;
  question: string;
  guardrailState: string;
  evidenceIds: string[];
  result: {
    status: string;
    blocked: boolean;
    explanation: {
      provider: string;
      llmStatus: string;
      modelFindings: string;
      contextAwareExplanation: string;
      citationReferences: Array<{
        evidenceId: string;
        documentTitle: string;
        publishingOrganization: string;
        sourceUrl: string;
        sectionReference: string;
      }>;
      unsupportedOrUnansweredQuestions?: string[];
    };
    sourceBreakdown?: {
      modelDerived?: string[];
      retrievedLiterature?: string[];
      clinicianAuthored?: string[];
      unsupported?: string[];
    };
    followUpQuestions?: string[];
  };
  createdAt: string;
}

const kindStyles: Record<CopilotResponse['kind'], string> = {
  answered: 'border-sky-700/70 bg-sky-950/20 text-sky-50',
  unavailable: 'border-amber-700/70 bg-amber-950/25 text-amber-50',
  not_supported: 'border-slate-700 bg-slate-950/60 text-slate-200',
};

export default function ClinicalCopilot({ result }: ClinicalCopilotProps) {
  const analysisId = typeof result.raw?.analysisId === 'string' ? result.raw.analysisId : '';
  const [question, setQuestion] = useState('');
  const [response, setResponse] = useState<CopilotResponse | null>(null);
  const [turns, setTurns] = useState<BackendTurn[]>([]);
  const [conversationSummary, setConversationSummary] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!analysisId) return;
    let active = true;
    void apiRequest<{ turns?: BackendTurn[]; conversationSummary?: string }>({
      endpoint: `/api/analyses/${analysisId}/copilot`,
      method: 'GET',
      requiresAuth: true,
      retries: 0,
    }).then((res) => {
      if (!active || res.error || !res.data) return;
      if (Array.isArray(res.data.turns)) setTurns(res.data.turns);
      if (typeof res.data.conversationSummary === 'string') setConversationSummary(res.data.conversationSummary);
    });
    return () => {
      active = false;
    };
  }, [analysisId]);

  const ask = async (rawQ: string) => {
    const trimmed = rawQ.trim();
    if (!analysisId) {
      setResponse(answerCopilotQuestion(result, trimmed));
      return;
    }
    if (!trimmed) {
      setResponse(answerCopilotQuestion(result, ''));
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSubmitting(true);
    setErrorMsg(null);
    const res = await apiRequest<BackendTurn>({
      endpoint: `/api/analyses/${analysisId}/copilot`,
      method: 'POST',
      body: { question: trimmed, assistanceContext: result.assistanceContext },
      requiresAuth: true,
      retries: 0,
    });
    if (controller.signal.aborted) return;
    setSubmitting(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error?.message || 'Copilot request failed; using deterministic local inspection.');
      setResponse(answerCopilotQuestion(result, trimmed));
      return;
    }
    setTurns((prev) => [...prev, res.data as BackendTurn]);
    setQuestion('');
    setResponse(null);
  };

  const cancelRequest = () => {
    abortRef.current?.abort();
    setSubmitting(false);
    setErrorMsg('Copilot request cancelled by clinician.');
  };

  const resetLocalView = () => {
    setResponse(null);
    setErrorMsg(null);
    setQuestion('');
  };

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      /* clipboard optional */
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void ask(question);
  };

  const latestTurn = turns[turns.length - 1];
  const suggestions = latestTurn?.result?.followUpQuestions?.length
    ? latestTurn.result.followUpQuestions
    : [
        'Why did the system abstain or require review?',
        'What evidence supports this explanation?',
        'What are the model limitations?',
        'What does the attribution heatmap represent?',
        'How does this assistance mode differ from another?',
      ];

  return (
    <section className="surface-card p-5" aria-labelledby="clinical-copilot-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Bot className="mt-0.5 h-5 w-5 text-sky-400" aria-hidden="true" />
          <div>
            <p className="eyebrow mb-1">Case-scoped grounded assistant</p>
            <h2 id="clinical-copilot-title" className="text-lg font-semibold">Clinical copilot</h2>
            <p className="mt-1 max-w-3xl text-xs leading-5 muted-copy">
              Scoped strictly to this case and allowlisted medical literature. Refuses autonomous treatment or prescribing requests.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2 py-1 text-[11px] font-medium">
            Mode: {result.assistanceContext.assistanceMode.replaceAll('_', ' ')}
          </span>
          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2 py-1 text-[11px] font-medium">
            <LockKeyhole className="h-3 w-3" aria-hidden="true" />
            {analysisId ? `Case ${analysisId.slice(0, 8)} (${turns.length})` : 'Session only'}
          </span>
          {(response || errorMsg || question) && (
            <button type="button" onClick={resetLocalView} className="secondary-action px-2 py-1 text-[11px]" title="Clear current draft/response">
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {conversationSummary && (
        <div className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs muted-copy">
          <strong>Context window summary:</strong> {conversationSummary}
        </div>
      )}

      <form onSubmit={submit} className="mt-4" aria-label="Ask clinical copilot">
        <label htmlFor="copilot-question" className="sr-only">Question for clinical copilot</label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="copilot-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ask about score provenance, uncertainty abstention, Grad-CAM limits, or supporting evidence"
            className="field-control flex-1"
          />
          {submitting ? (
            <button type="button" onClick={cancelRequest} className="secondary-action whitespace-nowrap px-4 py-2 text-xs">
              <Square className="mr-1.5 h-3.5 w-3.5 text-rose-400" />Cancel
            </button>
          ) : (
            <button type="submit" className="primary-action whitespace-nowrap px-4 py-2 text-xs">
              <Send className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />Ask copilot
            </button>
          )}
        </div>
      </form>

      <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]" aria-label="Suggested copilot questions">
        {suggestions.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            onClick={() => {
              setQuestion(suggestion);
              void ask(suggestion);
            }}
            className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1 hover:border-sky-500 hover:text-sky-400"
          >
            {suggestion}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="mt-3 rounded-lg border border-amber-700/70 bg-amber-950/20 px-3 py-2 text-xs text-amber-200 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => void ask(question)} className="underline font-semibold">Retry</button>
        </div>
      )}

      {turns.length > 0 && (
        <div className="mt-4 space-y-3" aria-label="Case copilot history">
          {turns.slice(-4).map((turn) => {
            const blocked = turn.result?.blocked;
            const exp = turn.result?.explanation;
            const citations = exp?.citationReferences || [];
            return (
              <div
                key={turn.turnId}
                className={`rounded-xl border p-3.5 text-xs ${
                  blocked ? 'border-amber-700 bg-amber-950/25 text-amber-50' : 'border-sky-700/60 bg-sky-950/15'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>Turn #{turn.turnIndex}: {turn.question}</strong>
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold ${
                      turn.guardrailState === 'passed' ? 'bg-emerald-950 text-emerald-200' : 'bg-amber-950 text-amber-200'
                    }`}>
                      {turn.guardrailState === 'passed' ? <ShieldCheck className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}
                      {turn.guardrailState.replaceAll('_', ' ')}
                    </span>
                    {exp && (
                      <button
                        type="button"
                        onClick={() => void copyText(turn.turnId, exp.contextAwareExplanation)}
                        className="rounded border border-[var(--border)] px-1.5 py-0.5 text-[11px] hover:border-sky-500"
                        aria-label="Copy response"
                      >
                        {copiedId === turn.turnId ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      </button>
                    )}
                  </div>
                </div>
                {exp && (
                  <>
                    <p className="mt-2 text-sm leading-6">{exp.contextAwareExplanation}</p>
                    {citations.length > 0 ? (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {citations.map((cit) => (
                          <a
                            key={cit.evidenceId}
                            href={cit.sourceUrl || '#'}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-sky-700/60 bg-[var(--surface)] px-2 py-1 text-[11px] text-sky-400 hover:underline"
                          >
                            [{cit.evidenceId.slice(0, 8)}] {cit.documentTitle} ({cit.sectionReference})
                            {cit.sourceUrl && <ExternalLink className="h-3 w-3" />}
                          </a>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-1.5 text-[11px] text-amber-300">No external literature citations matched; answer relies solely on case telemetry.</p>
                    )}
                    {exp.unsupportedOrUnansweredQuestions?.length ? (
                      <ul className="mt-2 list-disc pl-5 text-[11px] text-amber-200">
                        {exp.unsupportedOrUnansweredQuestions.map((u) => <li key={u}>{u}</li>)}
                      </ul>
                    ) : null}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      {response && (
        <div className={`mt-4 rounded-xl border p-4 ${kindStyles[response.kind]}`} role="status">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              {response.kind === 'not_supported' ? <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" /> : <Bot className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />}
              <div>
                <h3 className="font-semibold text-sm">{response.title}</h3>
                <p className="mt-1 text-sm leading-6">{response.answer}</p>
                {response.details.length > 0 && <ul className="mt-2 space-y-1 text-xs">{response.details.map((detail) => <li key={detail}>• {detail}</li>)}</ul>}
              </div>
            </div>
            <button type="button" onClick={() => void copyText('local', `${response.title}: ${response.answer}`)} aria-label="Copy response" className="rounded border border-slate-600 p-1 text-xs">
              {copiedId === 'local' ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
