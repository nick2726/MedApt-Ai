'use client';

import { useState } from 'react';
import { Check, LockKeyhole, Network, Play, ShieldAlert } from 'lucide-react';
import { NormalizedAnalysisResult } from '@/types';
import { executeControlledTool, proposeControlledTool, ToolExecutionResult, ToolProposal } from '@/utils/controlledTools';

interface ControlledToolPanelProps {
  result: NormalizedAnalysisResult;
}

export default function ControlledToolPanel({ result }: ControlledToolPanelProps) {
  const [question, setQuestion] = useState('');
  const [proposal, setProposal] = useState<ToolProposal | null>(null);
  const [execution, setExecution] = useState<ToolExecutionResult | null>(null);

  const propose = () => {
    setExecution(null);
    setProposal(proposeControlledTool(question));
  };

  const runApproved = () => {
    if (!proposal) return;
    setExecution(executeControlledTool(proposal.tool, result));
  };

  return (
    <section className="mt-8 surface-card p-5" aria-labelledby="controlled-tools-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Network className="mt-0.5 h-5 w-5 text-cyan-300" aria-hidden="true" />
          <div>
            <p className="eyebrow mb-2">Module 6 · controlled tools</p>
            <h2 id="controlled-tools-title" className="text-xl font-semibold text-slate-100">Tool access and MCP boundary</h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-300">Only three read-only tools are available locally. A proposal is shown before execution, and no tool can change analysis, retrieve external evidence, or finalize a clinical decision.</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-800/70 px-2.5 py-1 text-xs font-semibold text-amber-200"><LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />External MCP not configured</span>
      </div>

      <div className="mt-4 rounded-lg border border-slate-700 bg-slate-950/50 p-3 text-sm text-slate-300">
        <strong className="text-slate-100">Allowlisted operations:</strong> returned analysis summary, technical quality status, and evidence availability. External retrieval and write actions are disabled.
      </div>

      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <label htmlFor="controlled-tool-question" className="sr-only">Question for controlled tool layer</label>
        <input id="controlled-tool-question" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask the tool layer to read quality, evidence, or summary" className="field-control flex-1" />
        <button type="button" onClick={propose} className="primary-action whitespace-nowrap px-4 py-2"><ShieldAlert className="mr-2 h-4 w-4" aria-hidden="true" />Propose tool</button>
      </div>

      {proposal && (
        <div className="mt-4 rounded-lg border border-cyan-800/70 bg-cyan-950/20 p-4" role="status">
          <p className="text-xs font-semibold uppercase tracking-wide text-cyan-200">Proposed read-only call</p>
          <h3 className="mt-1 font-semibold text-slate-100">{proposal.label}</h3>
          <p className="mt-1 text-sm text-slate-300">{proposal.rationale}</p>
          <button type="button" onClick={runApproved} className="mt-3 inline-flex items-center rounded-lg border border-cyan-600/70 px-3 py-2 text-sm font-semibold text-cyan-100 hover:bg-cyan-900/40"><Play className="mr-2 h-4 w-4" aria-hidden="true" />Approve and run locally</button>
        </div>
      )}

      {!proposal && question.trim() && <div className="mt-4 rounded-lg border border-amber-800/70 bg-amber-950/20 p-3 text-sm text-amber-100" role="status">No allowlisted read-only tool matches that request. Nothing was executed.</div>}

      {execution && (
        <div className="mt-4 rounded-lg border border-emerald-800/70 bg-emerald-950/20 p-4 text-emerald-100" role="status">
          <h3 className="flex items-center gap-2 font-semibold"><Check className="h-4 w-4" aria-hidden="true" />{execution.title}</h3>
          <ul className="mt-2 space-y-1 text-sm">{execution.values.map((value) => <li key={value}>• {value}</li>)}</ul>
        </div>
      )}
    </section>
  );
}
