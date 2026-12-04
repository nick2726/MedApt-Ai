'use client';

import { ListChecks, ShieldCheck } from 'lucide-react';
import { AssistanceContext } from '@/types';
import { assistancePlan } from '@/utils/assistanceAdaptation';

interface AdaptiveAssistancePanelProps {
  context: AssistanceContext;
}

const priorityLabel = {
  urgent: 'Priority-first presentation',
  balanced: 'Balanced presentation',
  context: 'Context-first presentation',
  provenance: 'Provenance-first presentation',
} as const;

export default function AdaptiveAssistancePanel({ context }: AdaptiveAssistancePanelProps) {
  const plan = assistancePlan(context);

  return (
    <aside className="mt-4 rounded-xl border border-cyan-800/70 bg-cyan-950/20 p-4" aria-labelledby="adaptive-assistance-title">
      <div className="flex items-start gap-3">
        <ListChecks className="mt-0.5 h-5 w-5 shrink-0 text-cyan-300" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="adaptive-assistance-title" className="font-semibold text-slate-100">Adaptive presentation plan</h3>
            <span className="rounded-full border border-cyan-700/70 px-2.5 py-1 text-xs font-semibold text-cyan-200">{priorityLabel[plan.priority]}</span>
          </div>
          <p className="mt-1 text-sm leading-6 text-slate-300">{plan.rationale}</p>
          <ul className="mt-3 grid gap-2 text-sm text-slate-200 sm:grid-cols-2">
            {plan.focus.map((item) => <li key={item} className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />{item}</li>)}
          </ul>
        </div>
      </div>
    </aside>
  );
}
