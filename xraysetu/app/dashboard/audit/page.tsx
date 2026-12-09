'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { History, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import ProtectedRoute from '@/components/ProtectedRoute';
import DecisionReplayPanel from '@/components/ui/DecisionReplayPanel';
import { ClinicalAlert, SkeletonBlock, StatusBadge } from '@/components/ui/DesignPrimitives';
import useAuth, { hasAdminAccess } from '@/hooks/useAuth';
import { ReviewQueueItem, ReviewQueueResponse } from '@/types';
import { apiRequest } from '@/utils/apiClient';

function AuditLogsContent() {
  const { user } = useAuth();
  const isAdmin = hasAdminAccess(user);

  const [cases, setCases] = useState<ReviewQueueItem[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [chainStatus, setChainStatus] = useState<{ valid: boolean; eventCount?: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAuditCases = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiRequest<ReviewQueueResponse>({
      endpoint: '/api/review-queue?limit=30&offset=0',
      method: 'GET',
      requiresAuth: true,
    });
    setLoading(false);
    if (res.error || !res.data) {
      setError(res.error?.message || 'Unable to load authorized audit cases.');
      return;
    }
    setCases(res.data.results || []);
    if (res.data.results?.[0]) setSelectedId((cur) => cur || res.data!.results[0].id);
  }, []);

  useEffect(() => {
    if (isAdmin) {
      void loadAuditCases();
    } else {
      setLoading(false);
    }
  }, [isAdmin, loadAuditCases]);

  useEffect(() => {
    if (!selectedId || !isAdmin) return;
    setChainStatus(null);
    void apiRequest<{ integrity?: { valid: boolean; eventCount?: number } }>({
      endpoint: `/api/analyses/${selectedId}/audit-verify`,
      method: 'GET',
      requiresAuth: true,
      retries: 0,
    }).then((res) => {
      if (!res.error && res.data?.integrity) setChainStatus(res.data.integrity);
    });
  }, [isAdmin, selectedId]);

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <ClinicalAlert
          tone="warn"
          title="Administrator or Reviewer Access Required"
          action={<Link href="/dashboard" className="secondary-action px-3 py-1.5 text-xs">Back to Overview</Link>}
        >
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Cross-case audit chain logs are restricted to reviewer and administrator accounts. Standard users can view audit history inside individual owned cases.
          </span>
        </ClinicalAlert>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Audit Logs &amp; Decision Replay</h1>
          <p className="mt-1 text-sm muted-copy">
            Verify cryptographic audit-chain integrity and reconstruct chronological decision events per case.
          </p>
        </div>
        <button type="button" onClick={() => void loadAuditCases()} className="secondary-action px-3 py-2 text-xs">
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          Refresh
        </button>
      </div>

      {error && <ClinicalAlert tone="danger" role="alert" title="Audit log error">{error}</ClinicalAlert>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.35fr)]">
        <section className="surface-card p-4 space-y-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />
            <h2 className="text-sm font-semibold">Audited Cases ({cases.length})</h2>
          </div>
          {loading ? (
            <SkeletonBlock className="h-44" />
          ) : (
            <div className="space-y-2">
              {cases.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full rounded-md border p-3 text-left text-xs transition-colors ${
                    selectedId === c.id ? 'border-[var(--brand)] bg-[var(--brand)]/5' : 'border-[var(--border)] hover:bg-[var(--surface-raised)]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold">{c.id.slice(0, 8)}</span>
                    <span className="muted-copy tabular-nums">{c.event_count} events</span>
                  </div>
                  <div className="mt-1 muted-copy">{c.owner_username} · {new Date(c.created_at).toLocaleString()}</div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-4">
          {selectedId && chainStatus && (
            <div className="surface-card flex flex-wrap items-center justify-between gap-2 p-4 text-xs">
              <span className="font-mono">Case {selectedId}</span>
              <StatusBadge tone={chainStatus.valid ? 'success' : 'danger'}>
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Audit chain: {chainStatus.valid ? 'Verified' : 'Integrity mismatch'}
              </StatusBadge>
            </div>
          )}
          <DecisionReplayPanel analysisId={selectedId || undefined} />
        </section>
      </div>
    </div>
  );
}

export default function AuditLogsPage() {
  return (
    <ProtectedRoute>
      <AuditLogsContent />
    </ProtectedRoute>
  );
}
