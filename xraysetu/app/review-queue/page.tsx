'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { ClipboardList, RefreshCw, ShieldCheck } from 'lucide-react';
import ProtectedRoute from '@/components/ProtectedRoute';
import { ReviewQueueItem, ReviewQueueResponse } from '@/types';
import { apiRequest } from '@/utils/apiClient';

type QueueFilters = {
  status: string;
  priority: string;
  urgency: string;
  qualityStatus: string;
  createdFrom: string;
};

const initialFilters: QueueFilters = {
  status: '',
  priority: '',
  urgency: '',
  qualityStatus: '',
  createdFrom: '',
};

function formatDate(value?: string | null) {
  if (!value) return 'Not set';
  return new Date(value).toLocaleString();
}

function statusLabel(value: string) {
  return value.replaceAll('_', ' ');
}

function ReviewQueueContent() {
  const [filters, setFilters] = useState(initialFilters);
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

  const selected = useMemo(() => items.find((item) => item.id === selectedId) ?? null, [items, selectedId]);

  const loadQueue = async () => {
    setLoading(true);
    setError('');
    const query = new URLSearchParams();
    if (filters.status) query.set('status', filters.status);
    if (filters.priority) query.set('priority', filters.priority);
    if (filters.urgency) query.set('urgency', filters.urgency);
    if (filters.qualityStatus) query.set('quality_status', filters.qualityStatus);
    if (filters.createdFrom) query.set('created_from', filters.createdFrom);
    const response = await apiRequest<ReviewQueueResponse>({
      endpoint: `/api/review-queue${query.toString() ? `?${query.toString()}` : ''}`,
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
    setSelectedId((current) => response.data?.results.some((item) => item.id === current) ? current : response.data?.results[0]?.id ?? null);
  };

  useEffect(() => {
    void loadQueue();
  }, [filters.status, filters.priority, filters.urgency, filters.qualityStatus, filters.createdFrom]);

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

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3"><ClipboardList className="h-8 w-8 text-cyan-500" /><h1 className="text-3xl font-bold text-slate-900 dark:text-white">Clinician review queue</h1></div>
          <p className="mt-2 max-w-3xl text-slate-600 dark:text-slate-300">Review, assign, and document returned analyses without changing the model output. Final clinical decisions remain under the existing human-review controls.</p>
        </div>
        <button type="button" onClick={() => void loadQueue()} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"><RefreshCw className="h-4 w-4" />Refresh</button>
      </div>

      <section className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900" aria-label="Review queue filters">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Status<select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800"><option value="">All statuses</option><option value="needs_review">Needs review</option><option value="complete">Complete</option><option value="indeterminate">Indeterminate</option><option value="finalized">Finalized</option></select></label>
          <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Priority<select value={filters.priority} onChange={(event) => setFilters({ ...filters, priority: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800"><option value="">All priorities</option><option value="stat">Stat</option><option value="urgent">Urgent</option><option value="routine">Routine</option></select></label>
          <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Urgency<select value={filters.urgency} onChange={(event) => setFilters({ ...filters, urgency: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800"><option value="">All urgency</option><option value="stat">Stat</option><option value="urgent">Urgent</option><option value="routine">Routine</option></select></label>
          <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Quality<select value={filters.qualityStatus} onChange={(event) => setFilters({ ...filters, qualityStatus: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800"><option value="">All quality states</option><option value="needs_review">Needs review</option><option value="passed">Passed</option><option value="failed">Failed</option></select></label>
          <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Created from<input type="date" value={filters.createdFrom} onChange={(event) => setFilters({ ...filters, createdFrom: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-800" /></label>
        </div>
      </section>

      {error && <div className="mb-6 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/30 dark:text-red-100" role="alert">{error}</div>}
      {message && <div className="mb-6 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-100" role="status">{message}</div>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900" aria-labelledby="queue-list-title">
          <div className="mb-4 flex items-center justify-between"><h2 id="queue-list-title" className="font-semibold text-slate-900 dark:text-white">Cases ({count})</h2><span className="text-xs text-slate-500">{loading ? 'Loading…' : 'Live queue'}</span></div>
          <div className="space-y-3">
            {!loading && items.length === 0 && <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-slate-700">No cases match these filters.</p>}
            {items.map((item) => <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} className={`w-full rounded-lg border p-4 text-left transition ${selectedId === item.id ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-950/30' : 'border-slate-200 hover:border-cyan-300 dark:border-slate-700 dark:hover:border-cyan-700'}`}><div className="flex items-start justify-between gap-3"><div><div className="font-semibold text-slate-900 dark:text-white">{statusLabel(item.status)}</div><div className="mt-1 text-xs text-slate-500">{item.id.slice(0, 8)} · {formatDate(item.created_at)}</div></div><span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold capitalize text-slate-700 dark:bg-slate-800 dark:text-slate-200">{item.priority}</span></div><div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-600 dark:text-slate-300"><span>{item.urgency || 'Urgency unavailable'}</span><span>•</span><span>{item.quality_status.replaceAll('_', ' ')}</span><span>•</span><span>{item.assigned_to_username || 'Unassigned'}</span></div></button>)}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900" aria-labelledby="case-details-title">
          {!selected ? <div className="flex min-h-64 items-center justify-center text-center text-sm text-slate-500">Select a case to review.</div> : <>
            <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 id="case-details-title" className="text-xl font-semibold text-slate-900 dark:text-white">Case details</h2><p className="mt-1 break-all text-xs text-slate-500">{selected.id}</p></div><span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold capitalize text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"><ShieldCheck className="h-3.5 w-3.5" />{statusLabel(selected.assignment_status)}</span></div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2"><div className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800"><span className="block text-xs text-slate-500">Owner</span><strong>{selected.owner_username}</strong></div><div className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800"><span className="block text-xs text-slate-500">Model</span><strong>{selected.model_name || 'Unavailable'} {selected.model_version && `(${selected.model_version})`}</strong></div><div className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800"><span className="block text-xs text-slate-500">Clinical context</span><strong>{selected.clinical_setting || 'Unavailable'} · {selected.urgency || 'Unavailable'}</strong></div><div className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800"><span className="block text-xs text-slate-500">Review agreement</span><strong className="capitalize">{statusLabel(selected.review_agreement)}</strong></div></div>

            <form onSubmit={(event) => void submitWorkflow(event, 'assign')} className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-700"><h3 className="font-semibold text-slate-900 dark:text-white">Assignment</h3><p className="mt-1 text-xs text-slate-500">Use an active clinician username. Assignment changes do not alter inference.</p><div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-sm font-medium">Clinician username<input value={assignee} onChange={(event) => setAssignee(event.target.value)} placeholder="e.g. radiologist" className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800" /></label><label className="text-sm font-medium">Department<input value={department} onChange={(event) => setDepartment(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800" /></label><label className="text-sm font-medium">Priority<select value={priority} onChange={(event) => setPriority(event.target.value as typeof priority)} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800"><option value="routine">Routine</option><option value="urgent">Urgent</option><option value="stat">Stat</option></select></label><label className="text-sm font-medium">Assignment status<select value={assignmentStatus} onChange={(event) => setAssignmentStatus(event.target.value as typeof assignmentStatus)} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800"><option value="unassigned">Unassigned</option><option value="assigned">Assigned</option><option value="in_progress">In progress</option><option value="completed">Completed</option></select></label><label className="text-sm font-medium">Due date<input type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800" /></label></div><button type="submit" disabled={saving} className="mt-4 rounded-md bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-500 disabled:opacity-50">{saving ? 'Saving…' : 'Save assignment'}</button></form>

            <form onSubmit={(event) => void submitWorkflow(event, 'review_notes')} className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-700"><h3 className="font-semibold text-slate-900 dark:text-white">Structured review notes</h3><div className="mt-3 space-y-3"><label className="block text-sm font-medium">Review rationale<textarea value={reviewRationale} onChange={(event) => setReviewRationale(event.target.value)} maxLength={4000} className="mt-1 min-h-20 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800" /></label><label className="block text-sm font-medium">Agreement<select value={reviewAgreement} onChange={(event) => setReviewAgreement(event.target.value as typeof reviewAgreement)} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800"><option value="not_recorded">Not recorded</option><option value="agree">Agree</option><option value="disagree">Disagree</option><option value="uncertain">Uncertain</option></select></label><label className="block text-sm font-medium">Correction reason<textarea value={correctionReason} onChange={(event) => setCorrectionReason(event.target.value)} maxLength={4000} className="mt-1 min-h-20 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800" /></label><label className="block text-sm font-medium">Follow-up required<select value={followUpRequired} onChange={(event) => setFollowUpRequired(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800"><option value="">Not recorded</option><option value="true">Yes</option><option value="false">No</option></select></label></div><button type="submit" disabled={saving} className="mt-4 rounded-md border border-cyan-600 px-4 py-2 text-sm font-semibold text-cyan-700 hover:bg-cyan-50 disabled:opacity-50 dark:text-cyan-300 dark:hover:bg-cyan-950/30">{saving ? 'Saving…' : 'Save review notes'}</button></form>

            <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-700"><h3 className="font-semibold text-slate-900 dark:text-white">Case timeline</h3><ol className="mt-3 space-y-2">{selected.timeline.map((event) => <li key={`${event.eventType}-${event.createdAt}`} className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800"><span className="capitalize">{statusLabel(event.eventType)}</span><time className="text-xs text-slate-500">{formatDate(event.createdAt)}</time></li>)}</ol><p className="mt-3 text-xs text-slate-500">Timeline entries show event type and time only. Detailed audit payloads remain server-side.</p></div>
            <p className="mt-5 text-xs text-slate-500">Open the existing result workspace from the analysis session when you need the full image review controls.</p>
          </>}
        </section>
      </div>
    </div>
  );
}

export default function ReviewQueuePage() {
  return <ProtectedRoute><ReviewQueueContent /></ProtectedRoute>;
}
