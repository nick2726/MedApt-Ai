'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ClipboardCheck,
  FolderKanban,
  PlusCircle,
  RefreshCw,
} from 'lucide-react';
import ProtectedRoute from '@/components/ProtectedRoute';
import { ClinicalAlert, EmptyStatePanel, SkeletonBlock, StatusBadge, StatusTone } from '@/components/ui/DesignPrimitives';
import { ReviewQueueItem, ReviewQueueResponse } from '@/types';
import { apiRequest } from '@/utils/apiClient';

function formatShortDate(value?: string | null): string {
  if (!value) return 'Unavailable';
  return new Date(value).toLocaleDateString();
}

function statusTone(value: string): StatusTone {
  if (value === 'complete' || value === 'finalized' || value === 'reviewed') return 'success';
  if (value === 'needs_review' || value === 'indeterminate' || value === 'additional_review_requested') return 'warn';
  if (value === 'quality_failed' || value === 'error') return 'danger';
  return 'neutral';
}

function formatStatus(value?: string | null): string {
  if (!value) return 'Unavailable';
  return value.replaceAll('_', ' ');
}

function DashboardContent() {
  const [cases, setCases] = useState<ReviewQueueItem[]>([]);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiRequest<ReviewQueueResponse>({
      endpoint: '/api/review-queue?limit=100&offset=0',
      method: 'GET',
      requiresAuth: true,
    });
    setLoading(false);
    if (res.error || !res.data) {
      setCases([]);
      setTotalCount(null);
      setError(res.error?.message || 'Unable to load research cases.');
      return;
    }
    setCases(res.data.results || []);
    setTotalCount(typeof res.data.count === 'number' ? res.data.count : res.data.results.length);
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const metrics = useMemo(() => {
    if (totalCount === null) {
      return {
        total: 'Unavailable',
        completed: 'Unavailable',
        pendingReviews: 'Unavailable',
        requiringReview: 'Unavailable',
      };
    }
    const completed = cases.filter((c) => c.status === 'complete' || c.status === 'finalized').length;
    const pendingReviews = cases.filter(
      (c) => c.human_review_status === 'unreviewed' || c.assignment_status !== 'completed',
    ).length;
    const requiringReview = cases.filter(
      (c) => c.status === 'needs_review' || c.status === 'indeterminate' || c.status === 'quality_failed',
    ).length;
    return {
      total: String(totalCount),
      completed: String(completed),
      pendingReviews: String(pendingReviews),
      requiringReview: String(requiringReview),
    };
  }, [cases, totalCount]);

  const recentCases = useMemo(() => cases.slice(0, 5), [cases]);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      {/* Welcome Section */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Welcome back.</h1>
          <p className="mt-1 text-sm muted-copy">
            Manage your research cases and explore AI-assisted medical imaging.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="secondary-action px-3 py-2 text-xs"
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
          <Link href="/dashboard/analysis/new" className="primary-action px-4 py-2 text-sm">
            <PlusCircle className="mr-1.5 h-4 w-4" aria-hidden="true" />
            New Analysis
          </Link>
        </div>
      </div>

      {error && (
        <ClinicalAlert
          tone="warn"
          role="alert"
          title="Case telemetry unavailable"
          action={
            <button type="button" onClick={() => void loadDashboard()} className="secondary-action px-3 py-1 text-xs">
              Retry
            </button>
          }
        >
          {error}
        </ClinicalAlert>
      )}

      {/* Essential Overview Cards (Max 4) */}
      <section aria-labelledby="dashboard-metrics-title">
        <h2 id="dashboard-metrics-title" className="sr-only">Research Case Summary</h2>
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SkeletonBlock className="h-24" />
            <SkeletonBlock className="h-24" />
            <SkeletonBlock className="h-24" />
            <SkeletonBlock className="h-24" />
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
            <div className="surface-card p-5">
              <span className="text-xs font-medium muted-copy">Total Research Cases</span>
              <p className="mt-2 text-2xl font-semibold">{metrics.total}</p>
            </div>
            <div className="surface-card p-5">
              <span className="text-xs font-medium muted-copy">Completed Analyses</span>
              <p className="mt-2 text-2xl font-semibold">{metrics.completed}</p>
            </div>
            <div className="surface-card p-5">
              <span className="text-xs font-medium muted-copy">Pending Reviews</span>
              <p className="mt-2 text-2xl font-semibold">{metrics.pendingReviews}</p>
            </div>
            <div className="surface-card p-5">
              <span className="text-xs font-medium muted-copy">Cases Requiring Review</span>
              <p className="mt-2 text-2xl font-semibold">{metrics.requiringReview}</p>
            </div>
          </div>
        )}
      </section>

      {/* Quick Actions (3 Primary Actions) */}
      <section aria-labelledby="quick-actions-title" className="space-y-3">
        <h2 id="quick-actions-title" className="text-sm font-semibold">Quick Actions</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Link
            href="/dashboard/analysis/new"
            className="surface-card flex items-center justify-between p-4 transition-colors hover:border-[var(--brand)]"
          >
            <div className="flex items-center gap-3">
              <PlusCircle className="h-5 w-5 text-[var(--brand)]" aria-hidden="true" />
              <div>
                <div className="text-sm font-semibold">Start New Analysis</div>
                <div className="text-xs muted-copy">Upload chest X-ray &amp; context</div>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 muted-copy" aria-hidden="true" />
          </Link>

          <Link
            href="/dashboard/cases"
            className="surface-card flex items-center justify-between p-4 transition-colors hover:border-[var(--brand)]"
          >
            <div className="flex items-center gap-3">
              <FolderKanban className="h-5 w-5 text-[var(--brand)]" aria-hidden="true" />
              <div>
                <div className="text-sm font-semibold">View Research Cases</div>
                <div className="text-xs muted-copy">Search &amp; browse case library</div>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 muted-copy" aria-hidden="true" />
          </Link>

          <Link
            href="/dashboard/reviews"
            className="surface-card flex items-center justify-between p-4 transition-colors hover:border-[var(--brand)]"
          >
            <div className="flex items-center gap-3">
              <ClipboardCheck className="h-5 w-5 text-[var(--brand)]" aria-hidden="true" />
              <div>
                <div className="text-sm font-semibold">Open Review Queue</div>
                <div className="text-xs muted-copy">Assign &amp; verify clinician notes</div>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 muted-copy" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* Recent Activity */}
      <section className="surface-card overflow-hidden" aria-labelledby="recent-activity-title">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
          <h2 id="recent-activity-title" className="text-sm font-semibold">Recent Activity</h2>
          <Link href="/dashboard/cases" className="text-xs font-medium text-[var(--brand)] hover:underline">
            View All
          </Link>
        </div>

        {loading ? (
          <div className="space-y-3 p-5">
            <SkeletonBlock className="h-10" />
            <SkeletonBlock className="h-10" />
            <SkeletonBlock className="h-10" />
          </div>
        ) : recentCases.length === 0 ? (
          <div className="p-6">
            <EmptyStatePanel
              title="No research cases yet"
              description="Upload a chest radiograph in New Analysis to create your first research case record."
              action={
                <Link href="/dashboard/analysis/new" className="primary-action px-4 py-2 text-xs">
                  Start New Analysis
                </Link>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface-raised)] muted-copy">
                  <th className="px-5 py-2.5 font-medium">Case ID</th>
                  <th className="px-4 py-2.5 font-medium">Scan type</th>
                  <th className="px-4 py-2.5 font-medium">Created date</th>
                  <th className="px-4 py-2.5 font-medium">Analysis status</th>
                  <th className="px-4 py-2.5 font-medium">Review status</th>
                  <th className="px-5 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {recentCases.map((item) => (
                  <tr key={item.id} className="hover:bg-[var(--surface-raised)]/60">
                    <td className="px-5 py-3 font-mono font-medium">{item.id.slice(0, 8)}</td>
                    <td className="px-4 py-3 capitalize muted-copy">
                      Chest X-Ray{item.clinical_setting ? ` · ${item.clinical_setting}` : ''}
                    </td>
                    <td className="px-4 py-3 tabular-nums muted-copy">{formatShortDate(item.created_at)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge tone={statusTone(item.status)} className="capitalize">
                        {formatStatus(item.status)}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge tone={statusTone(item.human_review_status)} className="capitalize">
                        {formatStatus(item.human_review_status)}
                      </StatusBadge>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Link
                        href={`/dashboard/cases/${item.id}`}
                        className="font-medium text-[var(--brand)] hover:underline"
                      >
                        View Case
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <ProtectedRoute>
      <DashboardContent />
    </ProtectedRoute>
  );
}
