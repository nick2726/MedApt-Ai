'use client';

import { useEffect, useState } from 'react';
import { Check, LockKeyhole, Network, Play, ShieldAlert } from 'lucide-react';
import { NormalizedAnalysisResult } from '@/types';
import { apiRequest } from '@/utils/apiClient';
import { executeControlledTool, proposeControlledTool, ToolExecutionResult, ToolProposal } from '@/utils/controlledTools';

interface ControlledToolPanelProps {
  result: NormalizedAnalysisResult;
}

type BackendToolSpec = {
  name: string;
  description: string;
  readOnly: boolean;
};

export default function ControlledToolPanel({ result }: ControlledToolPanelProps) {
  const analysisId = typeof result.raw?.analysisId === 'string' ? result.raw.analysisId : '';
  const [question, setQuestion] = useState('');
  const [proposal, setProposal] = useState<ToolProposal | null>(null);
  const [execution, setExecution] = useState<ToolExecutionResult | null>(null);

  const [mcpTools, setMcpTools] = useState<BackendToolSpec[]>([]);
  const [selectedMcpTool, setSelectedMcpTool] = useState('read_case_summary');
  const [mcpQuery, setMcpQuery] = useState('consolidation uncertainty');
  const [mcpLoading, setMcpLoading] = useState(false);
  const [mcpOutput, setMcpOutput] = useState<Record<string, any> | null>(null);
  const [mcpError, setMcpError] = useState<string | null>(null);

  useEffect(() => {
    if (!analysisId) return;
    let active = true;
    void apiRequest<{ tools?: BackendToolSpec[] }>({
      endpoint: '/api/mcp/tools',
      method: 'GET',
      requiresAuth: true,
      retries: 0,
    }).then((res) => {
      if (active && !res.error && Array.isArray(res.data?.tools)) {
        setMcpTools(res.data.tools);
      }
    });
    return () => {
      active = false;
    };
  }, [analysisId]);

  const propose = () => {
    setExecution(null);
    setProposal(proposeControlledTool(question));
  };

  const runApproved = () => {
    if (!proposal) return;
    setExecution(executeControlledTool(proposal.tool, result));
  };

  const runBackendMcp = async () => {
    if (!analysisId) return;
    setMcpLoading(true);
    setMcpError(null);
    const args: Record<string, any> =
      selectedMcpTool === 'read_case_summary'
        ? { analysisId }
        : selectedMcpTool === 'search_approved_kb'
          ? { query: mcpQuery.trim() || 'pneumonia', topK: 3 }
          : {};
    const res = await apiRequest<Record<string, any>>({
      endpoint: '/api/mcp/tools',
      method: 'POST',
      body: { tool: selectedMcpTool, arguments: args },
      requiresAuth: true,
      retries: 0,
    });
    setMcpLoading(false);
    if (res.error || !res.data) {
      setMcpError(res.error?.message || 'Restricted MCP tool call failed.');
      return;
    }
    setMcpOutput(res.data);
  };

  return (
    <section className="mt-8 surface-card p-5" aria-labelledby="controlled-tools-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Network className="mt-0.5 h-5 w-5 text-cyan-300" aria-hidden="true" />
          <div>
            <p className="eyebrow mb-2">Module 6 · controlled tools &amp; MCP boundary</p>
            <h2 id="controlled-tools-title" className="text-xl font-semibold text-slate-100">Tool access and MCP boundary</h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-300">
              {mcpTools.length > 0
                ? 'Backend restricted read-only MCP router is active for schema-validated case, KB, model-card, and evaluation lookups. Write operations and diagnosis overrides are blocked.'
                : 'Only three read-only tools are available locally. A proposal is shown before execution, and no tool can change analysis or finalize a clinical decision.'}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-cyan-700/70 px-2.5 py-1 text-xs font-semibold text-cyan-200">
          <LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />
          {mcpTools.length > 0 ? `Restricted MCP (${mcpTools.length} read-only tools)` : 'External MCP not configured'}
        </span>
      </div>

      {mcpTools.length > 0 && (
        <div className="mt-4 rounded-xl border border-cyan-800/60 bg-slate-950/60 p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="mcp-tool-select" className="font-semibold text-slate-200">Approve backend read-only MCP call:</label>
            <select
              id="mcp-tool-select"
              value={selectedMcpTool}
              onChange={(e) => setSelectedMcpTool(e.target.value)}
              className="field-control w-auto px-2.5 py-1.5 text-xs"
            >
              {mcpTools.filter((t) => t.name !== 'get_evidence_metadata').map((t) => (
                <option key={t.name} value={t.name}>{t.name}</option>
              ))}
            </select>
            {selectedMcpTool === 'search_approved_kb' && (
              <input
                value={mcpQuery}
                onChange={(e) => setMcpQuery(e.target.value)}
                placeholder="Approved KB search query"
                className="field-control flex-1 px-2.5 py-1.5 text-xs"
              />
            )}
            <button
              type="button"
              disabled={mcpLoading}
              onClick={() => void runBackendMcp()}
              className="inline-flex items-center rounded-lg border border-cyan-600/70 px-3 py-1.5 font-semibold text-cyan-100 hover:bg-cyan-900/40 disabled:opacity-50"
            >
              <Play className="mr-1.5 h-3.5 w-3.5" />
              {mcpLoading ? 'Executing…' : 'Approve and call /api/mcp/tools'}
            </button>
          </div>
          {mcpError && <p className="text-rose-300">{mcpError}</p>}
          {mcpOutput && (
            <pre className="max-h-48 overflow-auto rounded border border-slate-800 bg-slate-950 p-2.5 text-[11px] text-slate-300">
              {JSON.stringify(mcpOutput, null, 2)}
            </pre>
          )}
        </div>
      )}

      <div className="mt-4 rounded-lg border border-slate-700 bg-slate-950/50 p-3 text-sm text-slate-300">
        <strong className="text-slate-100">Local inspection allowlist:</strong> returned analysis summary, technical quality status, and evidence availability. Write actions are disabled.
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
