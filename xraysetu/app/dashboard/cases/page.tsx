'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FolderKanban,
  PlusCircle,
  RefreshCw,
  Search,
} from 'lucide-react';
import ProtectedRoute from '@/components/ProtectedRoute';
import { ClinicalAlert, EmptyStatePanel, SkeletonBlock, StatusBadge, StatusTone } from '@/components/ui/DesignPrimitives';
import { ReviewQueueItem, ReviewQueueResponse } from '@/types';
import { apiRequest } from '@/utils/apiClient';

type SortOrder = 'newest' | 'oldest' | 'priority';

const PAGE_LIMIT = 20;

const PRIORITY_RANK: Record<ReviewQueueItem['priority'], number> = {
  stat: 3,
  urgent: 2,
  routine: 1,
};

function statusTone(value: string): StatusTone {
  if (value === 'complete' || value === 'finalized' || value === 'passed' || value === 'reviewed') return 'success';
  if (value === 'needs_review' || value === 'indeterminate') return 'warn';
  if (value === 'quality_failed' || value === 'failed' || value === 'error') return 'danger';
  return 'neutral';
}

function CaseLibraryContent() {
  const [cases, setCases] = useState<ReviewQueueItem[]>([]);
  const [count, setCount] = useState(0);
  const [offset, setOffset] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [createdFrom, setCreatedFrom] = useState('');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCases = useCallback(async () => {
    setLoading(true);
    setError(null);
    const query = new URLSearchParams();
    query.set('limit', String(PAGE_LIMIT));
    query.set('offset', String(offset));
    if (statusFilter) query.set('status', statusFilter);
    if (createdFrom) query.set('created_from', createdFrom);

    const res = await apiRequest<ReviewQueueResponse>({
      endpoint: `/api/review-queue?${query.toString()}`,
      method: 'GET',
      requiresAuth: true,
    });
    setLoading(false);
    if (res.error || !res.data) {
      setError(res.error?.message || 'Unable to load research cases.');
      return;
    }
    setCases(res.data.results || []);
    setCount(res.data.count || 0);
    setSelectedId((cur) =>
      res.data?.results.some((item) => item.id === cur) ? cur : res.data?.results[0]?.id ?? null,
    );
  }, [createdFrom, offset, statusFilter]);

  useEffect(() => {
    void loadCases();
  }, [loadCases]);

  const visibleCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = cases.filter((item) => {
      if (!q) return true;
      const hay = `${item.id} ${item.owner_username} ${item.model_name} ${item.clinical_setting || ''} ${item.status}`.toLowerCase();
      return hay.includes(q);
    });
    filtered.sort((a, b) => {
      if (sortOrder === 'priority') {
        const diff = (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0);
        if (diff !== 0) return diff;
      }
      const aTime = new Date(a.created_at).getTime();
      const bTime = new Date(b.created_at).getTime();
      return sortOrder === 'oldest' ? aTime - bTime : bTime - aTime;
    });
    return filtered;
  }, [cases, searchQuery, sortOrder]);

  const selected = useMemo(
    () => visibleCases.find((c) => c.id === selectedId) ?? visibleCases[0] ?? null,
    [selectedId, visibleCases],
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Case Library</h1>
          <p className="mt-1 text-sm muted-copy">
            Search, filter, and open individual research cases in the dedicated Clinical Workspace.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={() => void loadCases()} className="secondary-action px-3 py-2 text-xs">
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
          <Link href="/dashboard/analysis/new" className="primary-action px-4 py-2 text-xs">
            <PlusCircle className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            New Analysis
          </Link>
        </div>
      </div>

      {/* Filters */}
      <section className="surface-card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Case Library Filters">
        <label className="text-xs font-medium muted-copy">
          Search
          <div className="relative mt-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 muted-copy" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Case ID, setting, model…"
              className="field-control pl-8 text-xs"
            />
          </div>
        </label>

        <label className="text-xs font-medium muted-copy">
          Status
          <select
            value={statusFilter}
            onChange={(e) => { setOffset(0); setStatusFilter(e.target.value); }}
            className="field-control mt-1 text-xs"
          >
            <option value="">All statuses</option>
            <option value="complete">Complete</option>
            <option value="needs_review">Needs review</option>
            <option value="indeterminate">Indeterminate</option>
            <option value="quality_failed">Quality failed</option>
            <option value="finalized">Finalized</option>
          </select>
        </label>

        <label className="text-xs font-medium muted-copy">
          Created from
          <input
            type="date"
            value={createdFrom}
            onChange={(e) => { setOffset(0); setCreatedFrom(e.target.value); }}
            className="field-control mt-1 text-xs"
          />
        </label>

        <label className="text-xs font-medium muted-copy">
          Sort order
          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as SortOrder)}
            className="field-control mt-1 text-xs"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="priority">Highest priority</option>
          </select>
        </label>
      </section>

      {error && (
        <ClinicalAlert tone="danger" role="alert" title="Unable to load cases">
          {error}
        </ClinicalAlert>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)]">
        {/* Case List */}
        <section className="surface-card flex flex-col justify-between p-4" aria-labelledby="case-library-list-title">
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 id="case-library-list-title" className="text-sm font-semibold">
                Research Cases ({count})
              </h2>
              <span className="text-xs muted-copy tabular-nums">Showing {visibleCases.length}</span>
            </div>

            {loading ? (
              <div className="space-y-2.5">
                <SkeletonBlock className="h-16" />
                <SkeletonBlock className="h-16" />
                <SkeletonBlock className="h-16" />
              </div>
            ) : visibleCases.length === 0 ? (
              <EmptyStatePanel
                icon={<FolderKanban className="h-7 w-7" aria-hidden="true" />}
                title="No cases match filters"
                description="Clear active search or status filters to view persisted research cases."
              />
            ) : (
              <div className="space-y-2">
                {visibleCases.map((item) => {
                  const active = selected?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full rounded-md border p-3.5 text-left transition-colors ${
                        active
                          ? 'border-[var(--brand)] bg-[var(--brand)]/5'
                          : 'border-[var(--border)] hover:bg-[var(--surface-raised)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-mono text-xs font-semibold">{item.id.slice(0, 8)}</span>
                        <StatusBadge tone={statusTone(item.status)} className="capitalize">
                          {item.status.replaceAll('_', ' ')}
                        </StatusBadge>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs muted-copy">
                        <span>{new Date(item.created_at).toLocaleString()}</span>
                        <span>·</span>
                        <span className="capitalize">Review: {item.human_review_status.replaceAll('_', ' ')}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs muted-copy">
            <span className="tabular-nums">Offset {offset} · Limit {PAGE_LIMIT}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={offset === 0 || loading}
                onClick={() => setOffset((o) => Math.max(0, o - PAGE_LIMIT))}
                className="secondary-action px-2.5 py-1 text-xs disabled:opacity-40"
              >
                <ChevronLeft className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Previous
              </button>
              <button
                type="button"
                disabled={offset + cases.length >= count || loading}
                onClick={() => setOffset((o) => o + PAGE_LIMIT)}
                className="secondary-action px-2.5 py-1 text-xs disabled:opacity-40"
              >
                Next
                <ChevronRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>

        {/* Case Preview Pane (Metadata Only — Opens Full Workspace) */}
        <section className="surface-card p-5" aria-labelledby="case-preview-title">
          <h2 id="case-preview-title" className="text-sm font-semibold">Case Preview</h2>
          {!selected ? (
            <p className="mt-4 text-xs muted-copy">Select a case to preview metadata and open its Clinical Workspace.</p>
          ) : (
            <div className="mt-4 space-y-4">
              <div>
                <span className="text-xs muted-copy">Full Case ID</span>
                <p className="mt-0.5 break-all font-mono text-xs font-medium">{selected.id}</p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                  <span className="block muted-copy">Analysis Status</span>
                  <strong className="mt-0.5 block capitalize">{selected.status.replaceAll('_', ' ')}</strong>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                  <span className="block muted-copy">Scan Quality</span>
                  <strong className="mt-0.5 block capitalize">{selected.quality_status.replaceAll('_', ' ')}</strong>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                  <span className="block muted-copy">Human Review</span>
                  <strong className="mt-0.5 block capitalize">{selected.human_review_status.replaceAll('_', ' ')}</strong>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                  <span className="block muted-copy">Model</span>
                  <strong className="mt-0.5 block">{selected.model_name || 'Unavailable'}</strong>
                </div>
              </div>

              {selected.status_reason && (
                <p className="text-xs leading-5 muted-copy">{selected.status_reason}</p>
              )}

              <Link
                href={`/dashboard/cases/${selected.id}`}
                className="primary-action w-full text-xs"
              >
                <ExternalLink className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                View Case in Clinical Workspace
              </Link>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default function CasesPage() {
  return (
    <ProtectedRoute>
      <CaseLibraryContent />
    </ProtectedRoute>
  );
}
