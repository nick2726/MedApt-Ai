'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, CircleSlash2, Loader2, ShieldAlert } from 'lucide-react';
import { IntegrationComponentStatus, IntegrationStatusResponse } from '@/types';
import { apiRequest } from '@/utils/apiClient';
import { isDemoMode } from '@/lib/config';

type PanelState =
  | { kind: 'loading' }
  | { kind: 'unavailable'; message: string }
  | { kind: 'ready'; data: IntegrationStatusResponse };

const statusLabel: Record<IntegrationComponentStatus, string> = {
  configured: 'Configured',
  unavailable: 'Unavailable',
  disabled: 'Disabled',
  misconfigured: 'Misconfigured',
};

function StatusIcon({ status }: { status: IntegrationComponentStatus }) {
  if (status === 'configured') return <CheckCircle2 className="h-4 w-4 text-emerald-300" aria-hidden="true" />;
  if (status === 'misconfigured') return <ShieldAlert className="h-4 w-4 text-rose-300" aria-hidden="true" />;
  return <CircleSlash2 className="h-4 w-4 text-amber-300" aria-hidden="true" />;
}

function statusClass(status: IntegrationComponentStatus): string {
  if (status === 'configured') return 'border-emerald-800/70 bg-emerald-950/20';
  if (status === 'misconfigured') return 'border-rose-800/70 bg-rose-950/20';
  return 'border-amber-800/70 bg-amber-950/20';
}

export default function IntegrationStatusPanel() {
  const [state, setState] = useState<PanelState>({ kind: 'loading' });

  useEffect(() => {
    let cancelled = false;

    async function loadStatus() {
      if (isDemoMode()) {
        if (!cancelled) setState({ kind: 'unavailable', message: 'Live RAG and MCP status is unavailable in explicit demo mode.' });
        return;
      }

      const response = await apiRequest<IntegrationStatusResponse>({
        endpoint: '/api/integrations/status',
        method: 'GET',
        requiresAuth: true,
        retries: 0,
      });
      if (cancelled) return;
      if (response.error || !response.data?.integrations) {
        setState({ kind: 'unavailable', message: response.error?.message ?? 'The integration status service is unavailable.' });
        return;
      }
      setState({ kind: 'ready', data: response.data });
    }

    void loadStatus();
    return () => { cancelled = true; };
  }, []);

  return (
    <section className="mt-8 surface-card p-5" aria-labelledby="integration-status-title">
      <div className="flex items-start gap-3">
        <ShieldAlert className="mt-0.5 h-5 w-5 text-cyan-300" aria-hidden="true" />
        <div>
          <p className="eyebrow mb-2">Integration readiness</p>
          <h2 id="integration-status-title" className="text-xl font-semibold text-slate-100">Optional external LLM &amp; MCP configuration</h2>
          <p className="mt-1 text-sm leading-6 text-slate-300">Reflects optional hosted provider environment settings (`RAG_ENABLED` / `MCP_ENABLED`). The local curated Knowledge Base RAG and restricted read-only MCP router remain available independently.</p>
        </div>
      </div>

      {state.kind === 'loading' && (
        <p className="mt-4 flex items-center gap-2 text-sm text-slate-300" role="status"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Checking server integration configuration…</p>
      )}

      {state.kind === 'unavailable' && (
        <div className="mt-4 rounded-lg border border-amber-800/70 bg-amber-950/20 p-3 text-sm text-amber-100" role="status">
          <strong>Integrations unavailable.</strong> {state.message}
        </div>
      )}

      {state.kind === 'ready' && (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className={`rounded-lg border p-4 ${statusClass(state.data.integrations.rag.status)}`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold text-slate-100">RAG clinical chatbot</h3>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-200"><StatusIcon status={state.data.integrations.rag.status} />{statusLabel[state.data.integrations.rag.status]}</span>
            </div>
            <p className="mt-2 text-sm text-slate-300">
              {state.data.integrations.rag.status === 'configured'
                ? 'Server-side provider configuration is present; corpus and retrieval readiness still require verification.'
                : 'No clinical evidence answer is generated until an approved provider, corpus, and vector store are available.'}
            </p>
          </div>
          <div className={`rounded-lg border p-4 ${statusClass(state.data.integrations.mcp.status)}`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold text-slate-100">MCP tool bridge</h3>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-200"><StatusIcon status={state.data.integrations.mcp.status} />{statusLabel[state.data.integrations.mcp.status]}</span>
            </div>
            <p className="mt-2 text-sm text-slate-300">
              {state.data.integrations.mcp.status === 'configured'
                ? 'Server-side MCP connection settings are present; tool health is verified in a later phase.'
                : 'External MCP tools are unavailable; no external tool call will be attempted.'}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
