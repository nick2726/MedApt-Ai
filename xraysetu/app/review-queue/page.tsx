'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  ExternalLink,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import ProtectedRoute from '@/components/ProtectedRoute';
import { ClinicalAlert, EmptyStatePanel, SkeletonBlock, StatusBadge, StatusTone } from '@/components/ui/DesignPrimitives';
import { ReviewQueueItem, ReviewQueueResponse } from '@/types';
import { apiRequest } from '@/utils/apiClient';

type QueueFilters = {
  status: string;
  priority: string;
  urgency: string;
  qualityStatus: string;
  createdFrom: string;
};

type QuickCategory = 'all' | 'pending' | 'uncertain' | 'quality_failed' | 'disagree' | 'additional_review';
type SortOrder = 'newest' | 'priority' | 'oldest';

const PAGE_LIMIT = 25;

const initialFilters: QueueFilters = {
  status: '',
  priority: '',
  urgency: '',
  qualityStatus: '',
  createdFrom: '',
};

const QUICK_CATEGORIES: Array<{ id: QuickCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'uncertain', label: 'Uncertain' },
  { id: 'quality_failed', label: 'Quality failed' },
  { id: 'disagree', label: 'Disagree' },
  { id: 'additional_review', label: 'Additional review' },
];

const PRIORITY_RANK: Record<ReviewQueueItem['priority'], number> = {
  stat: 3,
  urgent: 2,
  routine: 1,
};

function formatDate(value?: string | null) {
  if (!value) return 'Not set';
  return new Date(value).toLocaleString();
}

function statusLabel(value: string) {
  return value.replaceAll('_', ' ');
}

function qualityTone(status: ReviewQueueItem['quality_status']): StatusTone {
  if (status === 'passed') return 'success';
  if (status === 'failed') return 'danger';
  if (status === 'needs_review') return 'warn';
  return 'neutral';
}

function priorityTone(priority: ReviewQueueItem['priority']): StatusTone {
  if (priority === 'stat') return 'danger';
  if (priority === 'urgent') return 'warn';
  return 'neutral';
}

function escapeCsv(value: unknown): string {
  const str = String(value ?? '');
  return `"${str.replaceAll('"', '""')}"`;
}

function ReviewQueueContent() {
  const [filters, setFilters] = useState<QueueFilters>(initialFilters);
  const [quickCategory, setQuickCategory] = useState<QuickCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [modelFilter, setModelFilter] = useState('');
  const [offset, setOffset] = useState(0);

  const [items, setItems] = useState<ReviewQueueItem[]>([]);
  const [count, setCount] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [assignee, setAssignee] = useState('');
  const [department, setDepartment] = useState('');
  const [priority, setPriority] = useState<'routine' | 'urgent' | 'stat'>('routine');
  const [assignmentStatus, setAssignmentStatus] = useState<'unassigned' | 'assigned' | 'in_progress' | 'completed'>('unassigned');
  const [dueAt, setDueAt] = useState('');
  const [reviewRationale, setReviewRationale] = useState('');
  const [reviewAgreement, setReviewAgreement] = useState<'not_recorded' | 'agree' | 'disagree' | 'uncertain'>('not_recorded');
  const [correctionReason, setCorrectionReason] = useState('');
  const [followUpRequired, setFollowUpRequired] = useState('');

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError('');
    const query = new URLSearchParams();
    query.set('limit', String(PAGE_LIMIT));
    query.set('offset', String(offset));
    if (filters.status) query.set('status', filters.status);
    if (filters.priority) query.set('priority', filters.priority);
    if (filters.urgency) query.set('urgency', filters.urgency);
    if (filters.qualityStatus) query.set('quality_status', filters.qualityStatus);
    if (filters.createdFrom) query.set('created_from', filters.createdFrom);
    const response = await apiRequest<ReviewQueueResponse>({
      endpoint: `/api/review-queue?${query.toString()}`,
      method: 'GET',
      requiresAuth: true,
    });
    setLoading(false);
    if (response.error || !response.data) {
      setError(response.error?.message || 'The review queue is unavailable.');
      return;
    }
    setItems(response.data.results);
    setCount(response.data.count);
    setSelectedId((current) =>
      response.data?.results.some((item) => item.id === current)
        ? current
        : response.data?.results[0]?.id ?? null,
    );
  }, [filters.createdFrom, filters.priority, filters.qualityStatus, filters.status, filters.urgency, offset]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const modelOptions = useMemo(() => {
    const versions = new Set<string>();
    items.forEach((item) => {
      const label = item.model_version || item.model_name;
      if (label) versions.add(label);
    });
    return Array.from(versions).sort();
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = items.filter((item) => {
      if (quickCategory === 'pending' && item.status !== 'needs_review' && item.assignment_status === 'completed') {
        return false;
      }
      if (quickCategory === 'uncertain' && item.review_agreement !== 'uncertain' && item.status !== 'indeterminate') {
        return false;
      }
      if (quickCategory === 'quality_failed' && item.quality_status !== 'failed' && item.status !== 'quality_failed') {
        return false;
      }
      if (quickCategory === 'disagree' && item.review_agreement !== 'disagree') {
        return false;
      }
      if (
        quickCategory === 'additional_review'
        && item.human_review_status !== 'additional_review'
        && item.follow_up_required !== true
      ) {
        return false;
      }
      if (modelFilter) {
        const ver = item.model_version || item.model_name;
        if (ver !== modelFilter) return false;
      }
      if (q) {
        const haystack = [
          item.id,
          item.owner_username,
          item.assigned_to_username || '',
          item.model_name,
          item.model_version,
          item.review_rationale,
          item.clinical_setting || '',
        ].join(' ').toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortOrder === 'priority') {
        const rankDiff = (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0);
        if (rankDiff !== 0) return rankDiff;
      }
      const aTime = new Date(a.created_at).getTime();
      const bTime = new Date(b.created_at).getTime();
      return sortOrder === 'oldest' ? aTime - bTime : bTime - aTime;
    });
    return list;
  }, [items, modelFilter, quickCategory, searchQuery, sortOrder]);

  const selected = useMemo(
    () => filteredItems.find((item) => item.id === selectedId) ?? filteredItems[0] ?? null,
    [filteredItems, selectedId],
  );

  useEffect(() => {
    if (!selected) return;
    setAssignee(selected.assigned_to_username || '');
    setDepartment(selected.assigned_department || '');
    setPriority(selected.priority);
    setAssignmentStatus(selected.assignment_status);
    setDueAt(selected.due_at ? new Date(selected.due_at).toISOString().slice(0, 16) : '');
    setReviewRationale(selected.review_rationale || '');
    setReviewAgreement(selected.review_agreement);
    setCorrectionReason(selected.correction_reason || '');
    setFollowUpRequired(selected.follow_up_required == null ? '' : String(selected.follow_up_required));
  }, [selected]);

  const submitWorkflow = async (event: FormEvent, action: 'assign' | 'review_notes') => {
    event.preventDefault();
    if (!selected) return;
    setSaving(true);
    setMessage('');
    setError('');
    const body = action === 'assign'
      ? {
          action,
          assigned_to_username: assignee.trim(),
          assigned_department: department.trim(),
          priority,
          assignment_status: assignmentStatus,
          due_at: dueAt ? new Date(dueAt).toISOString() : null,
        }
      : {
          action,
          review_rationale: reviewRationale.trim(),
          review_agreement: reviewAgreement,
          correction_reason: correctionReason.trim(),
          follow_up_required: followUpRequired === '' ? null : followUpRequired === 'true',
        };
    const response = await apiRequest({
      endpoint: `/api/review-queue/${selected.id}/workflow`,
      method: 'POST',
      body,
      requiresAuth: true,
    });
    setSaving(false);
    if (response.error) {
      setError(response.error.message);
      return;
    }
    setMessage(action === 'assign' ? 'Assignment updated.' : 'Structured review notes saved.');
    await loadQueue();
  };

  const handleExportCases = (format: 'json' | 'csv') => {
    if (filteredItems.length === 0) return;
    let blob: Blob;
    let filename: string;
    if (format === 'json') {
      blob = new Blob([JSON.stringify(filteredItems, null, 2)], { type: 'application/json' });
      filename = `medadapt-review-queue-${new Date().toISOString().slice(0, 10)}.json`;
    } else {
      const headers = [
        'id',
        'created_at',
        'status',
        'quality_status',
        'priority',
        'urgency',
        'clinical_setting',
        'human_review_status',
        'review_agreement',
        'assigned_to_username',
        'model_name',
        'model_version',
      ];
      const rows = filteredItems.map((item) =>
        [
          item.id,
          item.created_at,
          item.status,
          item.quality_status,
          item.priority,
          item.urgency || '',
          item.clinical_setting || '',
          item.human_review_status,
          item.review_agreement,
          item.assigned_to_username || '',
          item.model_name,
          item.model_version,
        ].map(escapeCsv).join(','),
      );
      blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
      filename = `medadapt-review-queue-${new Date().toISOString().slice(0, 10)}.csv`;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const hasPrevPage = offset > 0;
  const hasNextPage = offset + items.length < count;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow mb-1.5">Human-in-the-Loop Triage &amp; Case Library</p>
          <div className="flex items-center gap-2.5">
            <ClipboardList className="h-7 w-7 text-[var(--primary)]" aria-hidden="true" />
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Clinician review queue</h1>
          </div>
          <p className="mt-1.5 max-w-3xl text-sm muted-copy">
            Review, assign, and document authorized cases without altering the immutable AI output. Final clinical authority remains strictly human-controlled.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleExportCases('csv')}
            disabled={filteredItems.length === 0}
            className="secondary-action px-3 py-2 text-xs"
          >
            <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => handleExportCases('json')}
            disabled={filteredItems.length === 0}
            className="secondary-action px-3 py-2 text-xs"
          >
            <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => void loadQueue()}
            className="secondary-action px-3.5 py-2 text-xs"
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {/* Category Filter Pills + Search + Structured Filters */}
      <section className="surface-card space-y-4 p-4" aria-label="Review queue filters">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick queue categories">
            {QUICK_CATEGORIES.map((category) => {
              const active = quickCategory === category.id;
              return (
                <button
                  key={category.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setQuickCategory(category.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--primary)]'
                      : 'border-[var(--border)] hover:bg-[var(--surface-muted)]/60'
                  }`}
                >
                  {category.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 muted-copy" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search ID, clinician, model…"
                aria-label="Search review queue"
                className="field-control w-56 pl-8 py-1.5 text-xs"
              />
            </div>
            <select
              aria-label="Sort queue"
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value as SortOrder)}
              className="field-control py-1.5 text-xs"
            >
              <option value="newest">Sort: Newest first</option>
              <option value="priority">Sort: Highest priority</option>
              <option value="oldest">Sort: Oldest first</option>
            </select>
            <select
              aria-label="Filter by model version"
              value={modelFilter}
              onChange={(event) => setModelFilter(event.target.value)}
              className="field-control py-1.5 text-xs"
            >
              <option value="">All model versions</option>
              {modelOptions.map((ver) => (
                <option key={ver} value={ver}>{ver}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-3 border-t border-[var(--border)] pt-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-xs font-medium muted-copy">
            Status
            <select
              value={filters.status}
              onChange={(event) => { setOffset(0); setFilters({ ...filters, status: event.target.value }); }}
              className="field-control mt-1 w-full text-xs"
            >
              <option value="">All statuses</option>
              <option value="needs_review">Needs review</option>
              <option value="complete">Complete</option>
              <option value="indeterminate">Indeterminate</option>
              <option value="finalized">Finalized</option>
            </select>
          </label>
          <label className="text-xs font-medium muted-copy">
            Priority
            <select
              value={filters.priority}
              onChange={(event) => { setOffset(0); setFilters({ ...filters, priority: event.target.value }); }}
              className="field-control mt-1 w-full text-xs"
            >
              <option value="">All priorities</option>
              <option value="stat">Stat</option>
              <option value="urgent">Urgent</option>
              <option value="routine">Routine</option>
            </select>
          </label>
          <label className="text-xs font-medium muted-copy">
            Urgency
            <select
              value={filters.urgency}
              onChange={(event) => { setOffset(0); setFilters({ ...filters, urgency: event.target.value }); }}
              className="field-control mt-1 w-full text-xs"
            >
              <option value="">All urgency</option>
              <option value="stat">Stat</option>
              <option value="urgent">Urgent</option>
              <option value="routine">Routine</option>
            </select>
          </label>
          <label className="text-xs font-medium muted-copy">
            Quality
            <select
              value={filters.qualityStatus}
              onChange={(event) => { setOffset(0); setFilters({ ...filters, qualityStatus: event.target.value }); }}
              className="field-control mt-1 w-full text-xs"
            >
              <option value="">All quality states</option>
              <option value="needs_review">Needs review</option>
              <option value="passed">Passed</option>
              <option value="failed">Failed</option>
            </select>
          </label>
          <label className="text-xs font-medium muted-copy">
            Created from
            <input
              type="date"
              value={filters.createdFrom}
              onChange={(event) => { setOffset(0); setFilters({ ...filters, createdFrom: event.target.value }); }}
              className="field-control mt-1 w-full text-xs"
            />
          </label>
        </div>
      </section>

      {error && (
        <ClinicalAlert
          tone="danger"
          role="alert"
          title="Queue request error"
          action={
            <button type="button" onClick={() => void loadQueue()} className="secondary-action px-3 py-1 text-xs">
              Retry
            </button>
          }
        >
          {error}
        </ClinicalAlert>
      )}
      {message && (
        <ClinicalAlert tone="success" role="status" title="Workflow updated">
          {message}
        </ClinicalAlert>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        {/* Case List */}
        <section className="surface-card flex flex-col justify-between p-4" aria-labelledby="queue-list-title">
          <div>
            <div className="mb-4 flex items-center justify-between">
              <h2 id="queue-list-title" className="text-sm font-semibold">
                Cases ({filteredItems.length === count ? count : `${filteredItems.length} of ${count}`})
              </h2>
              <span className="text-xs muted-copy tabular-nums">{loading ? 'Loading…' : `Showing ${filteredItems.length}`}</span>
            </div>

            {loading ? (
              <div className="space-y-3">
                <SkeletonBlock className="h-20 w-full" />
                <SkeletonBlock className="h-20 w-full" />
                <SkeletonBlock className="h-20 w-full" />
              </div>
            ) : filteredItems.length === 0 ? (
              <EmptyStatePanel
                icon={<ClipboardList className="h-8 w-8" aria-hidden="true" />}
                title="No cases match these filters"
                description="Reset quick category chips or structured filters to view authorized studies."
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setQuickCategory('all');
                      setSearchQuery('');
                      setModelFilter('');
                      setFilters(initialFilters);
                      setOffset(0);
                    }}
                    className="secondary-action px-3 py-1.5 text-xs"
                  >
                    Clear filters
                  </button>
                }
              />
            ) : (
              <div className="space-y-2.5">
                {filteredItems.map((item) => {
                  const isSelected = selected?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      aria-current={isSelected ? 'true' : undefined}
                      className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                        isSelected
                          ? 'border-[var(--primary)] bg-[var(--primary)]/10'
                          : 'border-[var(--border)] hover:bg-[var(--surface-muted)]/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold capitalize text-sm">{statusLabel(item.status)}</div>
                          <div className="mt-0.5 font-mono text-xs muted-copy tabular-nums">
                            {item.id.slice(0, 8)} · {formatDate(item.created_at)}
                          </div>
                        </div>
                        <StatusBadge tone={priorityTone(item.priority)} className="capitalize">
                          {item.priority}
                        </StatusBadge>
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs muted-copy">
                        <StatusBadge tone={qualityTone(item.quality_status)}>
                          Quality: {statusLabel(item.quality_status)}
                        </StatusBadge>
                        <span>{item.urgency || 'Urgency N/A'}</span>
                        <span>·</span>
                        <span>{item.assigned_to_username || 'Unassigned'}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs muted-copy">
            <span className="tabular-nums">
              Offset {offset} · Limit {PAGE_LIMIT}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!hasPrevPage || loading}
                onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_LIMIT))}
                className="secondary-action px-2.5 py-1 text-xs disabled:opacity-40"
              >
                <ChevronLeft className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Previous
              </button>
              <button
                type="button"
                disabled={!hasNextPage || loading}
                onClick={() => setOffset((prev) => prev + PAGE_LIMIT)}
                className="secondary-action px-2.5 py-1 text-xs disabled:opacity-40"
              >
                Next
                <ChevronRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>

        {/* Case Details & HITL Review Forms */}
        <section className="surface-card p-5" aria-labelledby="case-details-title">
          {!selected ? (
            <EmptyStatePanel
              title="Select a case to review"
              description="Choose a case from the queue to inspect metadata, assign a clinician, or record structured review notes."
            />
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 id="case-details-title" className="text-xl font-semibold">Case details</h2>
                  <p className="mt-1 break-all font-mono text-xs muted-copy">{selected.id}</p>
                </div>
                <StatusBadge tone={selected.assignment_status === 'completed' ? 'success' : 'info'} className="capitalize">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {statusLabel(selected.assignment_status)}
                </StatusBadge>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3 text-sm">
                  <span className="block text-xs muted-copy">Owner</span>
                  <strong>{selected.owner_username}</strong>
                </div>
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3 text-sm">
                  <span className="block text-xs muted-copy">Model</span>
                  <strong>{selected.model_name || 'Unavailable'} {selected.model_version && `(${selected.model_version})`}</strong>
                </div>
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3 text-sm">
                  <span className="block text-xs muted-copy">Clinical context</span>
                  <strong className="capitalize">{selected.clinical_setting || 'Unavailable'} · {selected.urgency || 'Unavailable'}</strong>
                </div>
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3 text-sm">
                  <span className="block text-xs muted-copy">Review agreement</span>
                  <strong className="capitalize">{statusLabel(selected.review_agreement)}</strong>
                </div>
              </div>

              <form onSubmit={(event) => void submitWorkflow(event, 'assign')} className="mt-6 border-t border-[var(--border)] pt-5">
                <h3 className="text-sm font-semibold">Assignment</h3>
                <p className="mt-1 text-xs muted-copy">Use an active clinician username. Assignment changes do not alter inference.</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-medium muted-copy">
                    Clinician username
                    <input
                      value={assignee}
                      onChange={(event) => setAssignee(event.target.value)}
                      placeholder="e.g. radiologist"
                      className="field-control mt-1 w-full text-sm"
                    />
                  </label>
                  <label className="text-xs font-medium muted-copy">
                    Department
                    <input
                      value={department}
                      onChange={(event) => setDepartment(event.target.value)}
                      className="field-control mt-1 w-full text-sm"
                    />
                  </label>
                  <label className="text-xs font-medium muted-copy">
                    Priority
                    <select
                      value={priority}
                      onChange={(event) => setPriority(event.target.value as typeof priority)}
                      className="field-control mt-1 w-full text-sm"
                    >
                      <option value="routine">Routine</option>
                      <option value="urgent">Urgent</option>
                      <option value="stat">Stat</option>
                    </select>
                  </label>
                  <label className="text-xs font-medium muted-copy">
                    Assignment status
                    <select
                      value={assignmentStatus}
                      onChange={(event) => setAssignmentStatus(event.target.value as typeof assignmentStatus)}
                      className="field-control mt-1 w-full text-sm"
                    >
                      <option value="unassigned">Unassigned</option>
                      <option value="assigned">Assigned</option>
                      <option value="in_progress">In progress</option>
                      <option value="completed">Completed</option>
                    </select>
                  </label>
                  <label className="text-xs font-medium muted-copy sm:col-span-2">
                    Due date
                    <input
                      type="datetime-local"
                      value={dueAt}
                      onChange={(event) => setDueAt(event.target.value)}
                      className="field-control mt-1 w-full text-sm"
                    />
                  </label>
                </div>
                <button type="submit" disabled={saving} className="primary-action mt-4 px-4 py-2 text-xs">
                  {saving ? 'Saving…' : 'Save assignment'}
                </button>
              </form>

              <form onSubmit={(event) => void submitWorkflow(event, 'review_notes')} className="mt-6 border-t border-[var(--border)] pt-5">
                <h3 className="text-sm font-semibold">Structured review notes</h3>
                <div className="mt-3 space-y-3">
                  <label className="block text-xs font-medium muted-copy">
                    Review rationale
                    <textarea
                      value={reviewRationale}
                      onChange={(event) => setReviewRationale(event.target.value)}
                      maxLength={4000}
                      className="field-control mt-1 min-h-20 w-full text-sm"
                    />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-medium muted-copy">
                      Agreement
                      <select
                        value={reviewAgreement}
                        onChange={(event) => setReviewAgreement(event.target.value as typeof reviewAgreement)}
                        className="field-control mt-1 w-full text-sm"
                      >
                        <option value="not_recorded">Not recorded</option>
                        <option value="agree">Agree</option>
                        <option value="disagree">Disagree</option>
                        <option value="uncertain">Uncertain</option>
                      </select>
                    </label>
                    <label className="block text-xs font-medium muted-copy">
                      Follow-up required
                      <select
                        value={followUpRequired}
                        onChange={(event) => setFollowUpRequired(event.target.value)}
                        className="field-control mt-1 w-full text-sm"
                      >
                        <option value="">Not recorded</option>
                        <option value="true">Yes</option>
                        <option value="false">No</option>
                      </select>
                    </label>
                  </div>
                  <label className="block text-xs font-medium muted-copy">
                    Correction reason
                    <textarea
                      value={correctionReason}
                      onChange={(event) => setCorrectionReason(event.target.value)}
                      maxLength={4000}
                      className="field-control mt-1 min-h-20 w-full text-sm"
                    />
                  </label>
                </div>
                <button type="submit" disabled={saving} className="secondary-action mt-4 px-4 py-2 text-xs">
                  {saving ? 'Saving…' : 'Save review notes'}
                </button>
              </form>

              <div className="mt-6 border-t border-[var(--border)] pt-5">
                <h3 className="text-sm font-semibold">Case timeline</h3>
                <ol className="mt-3 space-y-2">
                  {selected.timeline.map((event) => (
                    <li
                      key={`${event.eventType}-${event.createdAt}`}
                      className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 px-3 py-2 text-xs"
                    >
                      <span className="capitalize">{statusLabel(event.eventType)}</span>
                      <time className="font-mono muted-copy tabular-nums">{formatDate(event.createdAt)}</time>
                    </li>
                  ))}
                </ol>
                <p className="mt-2.5 text-xs muted-copy">
                  Timeline entries display event type and timestamp only. Full Decision Replay audit payloads remain inside the authorized case workspace.
                </p>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
                <p className="text-xs muted-copy">
                  Inspect original model outputs, attribution overlays, RAG evidence, and HITL controls.
                </p>
                <Link href={`/dashboard/cases/${selected.id}`} className="primary-action px-3.5 py-2 text-xs">
                  <ExternalLink className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  Open in clinical workspace
                </Link>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

export default function ReviewQueuePage() {
  return (
    <ProtectedRoute>
      <ReviewQueueContent />
    </ProtectedRoute>
  );
}
