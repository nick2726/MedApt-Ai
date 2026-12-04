'use client';

import { FormEvent, useState } from 'react';
import { Bot, LockKeyhole, Send, ShieldAlert } from 'lucide-react';
import { NormalizedAnalysisResult } from '@/types';
import { answerCopilotQuestion, CopilotResponse } from '@/utils/clinicalCopilot';

interface ClinicalCopilotProps {
  result: NormalizedAnalysisResult;
}

const kindStyles: Record<CopilotResponse['kind'], string> = {
  answered: 'border-cyan-800/70 bg-cyan-950/20 text-cyan-50',
  unavailable: 'border-amber-800/70 bg-amber-950/25 text-amber-50',
  not_supported: 'border-slate-700 bg-slate-950/60 text-slate-200',
};

export default function ClinicalCopilot({ result }: ClinicalCopilotProps) {
  const [question, setQuestion] = useState('');
  const [response, setResponse] = useState<CopilotResponse | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setResponse(answerCopilotQuestion(result, question));
  };

  return (
    <section className="mt-8 surface-card p-5" aria-labelledby="clinical-copilot-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Bot className="mt-0.5 h-5 w-5 text-cyan-300" aria-hidden="true" />
          <div>
            <p className="eyebrow mb-2">Module 4 · grounded inspection</p>
            <h2 id="clinical-copilot-title" className="text-xl font-semibold text-slate-100">Clinical copilot</h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-300">
              Ask about fields returned by this analysis. Responses are deterministic and grounded in the current result; this copilot does not invent findings or provide treatment recommendations.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-300"><LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />Session only</span>
      </div>

      <form onSubmit={submit} className="mt-5" aria-label="Ask clinical copilot">
        <label htmlFor="copilot-question" className="sr-only">Question for clinical copilot</label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input id="copilot-question" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about the returned score, quality, limitations, or evidence" className="field-control flex-1" />
          <button type="submit" className="primary-action whitespace-nowrap px-4 py-2"><Send className="mr-2 h-4 w-4" aria-hidden="true" />Ask copilot</button>
        </div>
      </form>

      <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-400" aria-label="Suggested copilot questions">
        {['What score was returned?', 'What are the limitations?', 'Is evidence available?'].map((suggestion) => <button key={suggestion} type="button" onClick={() => { setQuestion(suggestion); setResponse(answerCopilotQuestion(result, suggestion)); }} className="rounded-full border border-slate-700 px-3 py-1.5 hover:border-cyan-500 hover:text-cyan-200">{suggestion}</button>)}
      </div>

      {response && (
        <div className={`mt-5 rounded-xl border p-4 ${kindStyles[response.kind]}`} role="status">
          <div className="flex items-start gap-3">
            {response.kind === 'not_supported' ? <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" /> : <Bot className="mt-0.5 h-5 w-5 shrink-0 text-cyan-300" aria-hidden="true" />}
            <div>
              <h3 className="font-semibold">{response.title}</h3>
              <p className="mt-1 text-sm leading-6">{response.answer}</p>
              {response.details.length > 0 && <ul className="mt-3 space-y-1 text-sm">{response.details.map((detail) => <li key={detail}>• {detail}</li>)}</ul>}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
