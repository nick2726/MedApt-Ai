'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, FlaskConical, Play, Plus, RefreshCw, ShieldAlert, Users } from 'lucide-react';
import ProtectedRoute from '@/components/ProtectedRoute';
import { ClinicalAlert, SkeletonBlock, StatusBadge } from '@/components/ui/DesignPrimitives';
import useAuth, { hasAdminAccess } from '@/hooks/useAuth';
import { isDemoMode } from '@/lib/config';
import { apiRequest } from '@/utils/apiClient';

interface ExperimentSummary {
  id: string;
  title: string;
  description: string;
  protocolVersion: string;
  datasetVersion: string;
  modelVersion: string;
  contextPolicyVersion: string;
  randomSeed: number;
  conditionsEnabled: string[];
  counterbalanced: boolean;
  status: string;
  caseCount: number;
  participantCount: number;
  completedSessionsCount: number;
  totalSessionsCount: number;
  createdAt: string;
}

interface AssignedSessionRow {
  id: string;
  experimentId: string;
  experimentTitle: string;
  caseIdentifier: string;
  condition: string;
  sequenceIndex: number;
  status: string;
}

interface AnalysisOption {
  id: string;
  status: string;
  created_at?: string;
}

const CONDITION_LABELS: Record<string, string> = {
  human_only: 'Condition A: Human Only',
  ai_only: 'Condition B: AI Only',
  static_ai: 'Condition C: Static AI + Human',
  adaptive_ai: 'Condition D: Adaptive AI + Human',
  adaptive_no_rag: 'Ablation: Adaptive w/o RAG',
};

function EvaluationStudyContent() {
  const { user } = useAuth();
  const canManage = hasAdminAccess(user);

  const [experiments, setExperiments] = useState<ExperimentSummary[]>([]);
  const [selectedExpId, setSelectedExpId] = useState<string>('');
  const [sessions, setSessions] = useState<AssignedSessionRow[]>([]);
  const [analyses, setAnalyses] = useState<AnalysisOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Create experiment form
  const [newTitle, setNewTitle] = useState('Phase 5 Clinical Crossover Study');
  const [newDesc, setNewDesc] = useState('Controlled blinded evaluation comparing Human Only, AI Only, Static AI, and Adaptive AI.');
  const [newSeed, setNewSeed] = useState(42);
  const [includeAblation, setIncludeAblation] = useState(true);

  // Add case form
  const [caseIdInput, setCaseIdInput] = useState('');
  const [caseRefLabel, setCaseRefLabel] = useState<'positive' | 'negative' | 'indeterminate' | 'unlabelled'>('unlabelled');
  const [caseAnalysisId, setCaseAnalysisId] = useState('');
  const [caseSummary, setCaseSummary] = useState('');

  // Enroll participant form
  const [pseudoId, setPseudoId] = useState('');
  const [qualification, setQualification] = useState<'clinician' | 'radiologist' | 'medical_trainee' | 'usability_simulation'>('usability_simulation');
  const [consentChecked, setConsentChecked] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (isDemoMode()) {
      setError('Controlled evaluation study endpoints require an authenticated live backend.');
      setLoading(false);
      return;
    }

    const [expRes, sessRes, anaRes] = await Promise.allSettled([
      apiRequest<{ experiments: ExperimentSummary[] }>({ endpoint: '/api/research/experiments', method: 'GET', requiresAuth: true }),
      apiRequest<{ sessions: AssignedSessionRow[] }>({ endpoint: '/api/research/sessions', method: 'GET', requiresAuth: true }),
      apiRequest<{ results?: AnalysisOption[]; analyses?: AnalysisOption[] }>({ endpoint: '/api/analyses?limit=25', method: 'GET', requiresAuth: true }),
    ]);

    setLoading(false);
    if (expRes.status === 'fulfilled' && expRes.value?.data?.experiments) {
      const list = expRes.value.data.experiments;
      setExperiments(list);
      if (list.length > 0 && !selectedExpId) {
        setSelectedExpId(list[0].id);
      }
    } else if (expRes.status === 'fulfilled' && expRes.value?.error) {
      setError(expRes.value.error.message || 'Unable to load evaluation experiments.');
    }

    if (sessRes.status === 'fulfilled' && sessRes.value?.data?.sessions) {
      setSessions(sessRes.value.data.sessions);
    }

    if (anaRes.status === 'fulfilled' && anaRes.value?.data) {
      const list = anaRes.value.data.analyses || anaRes.value.data.results || [];
      setAnalyses(Array.isArray(list) ? list : []);
    }
  }, [selectedExpId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateExperiment = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setActionMsg(null);
    setError(null);
    const conditionsEnabled = includeAblation
      ? ['human_only', 'ai_only', 'static_ai', 'adaptive_no_rag', 'adaptive_ai']
      : ['human_only', 'ai_only', 'static_ai', 'adaptive_ai'];

    const res = await apiRequest<ExperimentSummary>({
      endpoint: '/api/research/experiments',
      method: 'POST',
      body: {
        title: newTitle,
        description: newDesc,
        randomSeed: Number(newSeed) || 42,
        counterbalanced: true,
        conditionsEnabled,
      },
      requiresAuth: true,
    });
    setBusy(false);
    if (res.error || !res.data) {
      setError(res.error?.message || 'Failed to create experiment.');
      return;
    }
    setSelectedExpId(res.data.id);
    setActionMsg(`Created protocol "${res.data.title}" (${res.data.protocolVersion}).`);
    await loadData();
  };

  const handleAddCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExpId) return;
    setBusy(true);
    setActionMsg(null);
    setError(null);
    const res = await apiRequest({
      endpoint: `/api/research/experiments/${selectedExpId}/cases`,
      method: 'POST',
      body: {
        caseIdentifier: caseIdInput.trim(),
        referenceLabel: caseRefLabel,
        analysisId: caseAnalysisId || undefined,
        clinicalSummary: caseSummary.trim(),
      },
      requiresAuth: true,
    });
    setBusy(false);
    if (res.error) {
      setError(res.error.message || 'Failed to add study case.');
      return;
    }
    setCaseIdInput('');
    setCaseSummary('');
    setActionMsg('Added de-identified study case cleanly.');
    await loadData();
  };

  const handleEnrollParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExpId) return;
    setBusy(true);
    setActionMsg(null);
    setError(null);
    const res = await apiRequest<{ pseudonymousId: string; assignedConditionOrder: string[] }>({
      endpoint: `/api/research/experiments/${selectedExpId}/participants`,
      method: 'POST',
      body: {
        pseudonymousId: pseudoId.trim(),
        qualification,
        consentRecorded: consentChecked,
      },
      requiresAuth: true,
    });
    setBusy(false);
    if (res.error || !res.data) {
      setError(res.error?.message || 'Participant enrollment failed.');
      return;
    }
    setPseudoId('');
    setConsentChecked(false);
    setActionMsg(`Enrolled ${res.data.pseudonymousId} with condition order: ${res.data.assignedConditionOrder.join(' -> ')}.`);
    await loadData();
  };

  const handleAssignSessions = async () => {
    if (!selectedExpId) return;
    setBusy(true);
    setActionMsg(null);
    setError(null);
    const res = await apiRequest<{ createdSessions: number; totalSessions: number }>({
      endpoint: `/api/research/experiments/${selectedExpId}/assign`,
      method: 'POST',
      body: {},
      requiresAuth: true,
    });
    setBusy(false);
    if (res.error || !res.data) {
      setError(res.error?.message || 'Failed to assign counterbalanced sessions.');
      return;
    }
    setActionMsg(`Assigned ${res.data.createdSessions} new blinded sessions (${res.data.totalSessions} total).`);
    await loadData();
  };

  const handleRunAiOnly = async () => {
    if (!selectedExpId) return;
    setBusy(true);
    setActionMsg(null);
    setError(null);
    const res = await apiRequest<{ recordedAiOnlyCases: number }>({
      endpoint: `/api/research/experiments/${selectedExpId}/run-ai-only`,
      method: 'POST',
      body: {},
      requiresAuth: true,
    });
    setBusy(false);
    if (res.error || !res.data) {
      setError(res.error?.message || 'Failed to record AI-only baseline.');
      return;
    }
    setActionMsg(`Recorded Condition B (AI Only) baseline on ${res.data.recordedAiOnlyCases} linked cases.`);
    await loadData();
  };

  const selectedExperiment = experiments.find((exp) => exp.id === selectedExpId) || null;

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-8 sm:px-6 lg:px-8" role="status">
        <SkeletonBlock className="h-12 w-72" />
        <SkeletonBlock className="h-56 w-full" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-[var(--brand)]" aria-hidden="true" />
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Controlled Human-AI Evaluation Study</h1>
          </div>
          <p className="mt-1 text-sm muted-copy">
            Blinded, counterbalanced 4-condition crossover workspace with backend-enforced feature gating, SUS/NASA-TLX capture, and immutable audit logs.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/dashboard/analytics" className="secondary-action px-3 py-2 text-xs">
            View Study Analytics
          </Link>
          <button type="button" onClick={() => void loadData()} className="secondary-action px-3 py-2 text-xs">
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      <ClinicalAlert tone="info" title="Research Ethics &amp; Scientific Integrity Safeguards">
        Participants review de-identified cases only with blinded ground-truth labels. Informed consent is mandatory prior to assignment, AI outputs remain uncalibrated research scores, and simulated usability testers are logged separately from qualified clinicians.
      </ClinicalAlert>

      {error && <ClinicalAlert tone="danger" role="alert" title="Action Error">{error}</ClinicalAlert>}
      {actionMsg && <ClinicalAlert tone="success" title="Study Update">{actionMsg}</ClinicalAlert>}

      {/* Assigned Participant Sessions */}
      <section className="surface-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Your Assigned Evaluation Sessions</h2>
            <p className="text-xs muted-copy">
              Each session enforces its experimental condition server-side (Human Only, Static AI, Adaptive w/o RAG, or Full Adaptive AI).
            </p>
          </div>
          <StatusBadge tone="neutral">{sessions.length} Assigned</StatusBadge>
        </div>

        {sessions.length === 0 ? (
          <div className="mt-4 rounded-md border border-dashed border-[var(--border)] p-6 text-center text-xs muted-copy">
            No blinded human evaluation sessions are currently assigned to your account.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] muted-copy">
                  <th className="py-2 pr-3 font-medium">Seq</th>
                  <th className="py-2 px-3 font-medium">Case ID</th>
                  <th className="py-2 px-3 font-medium">Experiment</th>
                  <th className="py-2 px-3 font-medium">Assigned Condition</th>
                  <th className="py-2 px-3 font-medium">Status</th>
                  <th className="py-2 pl-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 pr-3 tabular-nums">#{s.sequenceIndex + 1}</td>
                    <td className="py-2.5 px-3 font-medium">{s.caseIdentifier}</td>
                    <td className="py-2.5 px-3 muted-copy">{s.experimentTitle}</td>
                    <td className="py-2.5 px-3">
                      <StatusBadge tone={s.condition === 'adaptive_ai' ? 'info' : 'neutral'}>
                        {CONDITION_LABELS[s.condition] || s.condition}
                      </StatusBadge>
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusBadge tone={s.status === 'completed' ? 'success' : 'warn'}>{s.status}</StatusBadge>
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <Link href={`/dashboard/evaluation-study/${s.id}`} className="primary-action inline-flex items-center px-3 py-1.5 text-xs">
                        {s.status === 'completed' ? 'Inspect Completed' : 'Open Blinded Review'}
                        <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Study Protocol & Enrollment Console */}
      {canManage ? (
        <section className="grid gap-6 lg:grid-cols-2">
          {/* Active Experiment Selector & Protocol Creation */}
          <div className="surface-card space-y-5 p-6">
            <div>
              <h2 className="text-base font-semibold">1. Study Protocols</h2>
              <p className="text-xs muted-copy">Select an active study protocol or initialize a counterbalanced crossover design.</p>
            </div>

            {experiments.length > 0 && (
              <div className="space-y-2">
                <label className="block text-xs font-medium" htmlFor="exp-select">Active Experiment Protocol</label>
                <select
                  id="exp-select"
                  value={selectedExpId}
                  onChange={(e) => setSelectedExpId(e.target.value)}
                  className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs"
                >
                  {experiments.map((exp) => (
                    <option key={exp.id} value={exp.id}>
                      {exp.title} ({exp.caseCount} cases · {exp.participantCount} participants · seed {exp.randomSeed})
                    </option>
                  ))}
                </select>
                {selectedExperiment && (
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <button type="button" disabled={busy} onClick={() => void handleAssignSessions()} className="primary-action px-3 py-1.5 text-xs">
                      <Users className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Assign Counterbalanced Sessions
                    </button>
                    <button type="button" disabled={busy} onClick={() => void handleRunAiOnly()} className="secondary-action px-3 py-1.5 text-xs">
                      <Play className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Run Condition B (AI Only)
                    </button>
                  </div>
                )}
              </div>
            )}

            <form onSubmit={(e) => void handleCreateExperiment(e)} className="space-y-3 border-t border-[var(--border)] pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide muted-copy">Create New Experiment</h3>
              <div>
                <label className="block text-xs font-medium" htmlFor="new-exp-title">Title</label>
                <input
                  id="new-exp-title"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium" htmlFor="new-exp-desc">Protocol Description</label>
                <textarea
                  id="new-exp-desc"
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <label className="block text-xs font-medium" htmlFor="new-exp-seed">Random Seed</label>
                  <input
                    id="new-exp-seed"
                    type="number"
                    value={newSeed}
                    onChange={(e) => setNewSeed(Number(e.target.value))}
                    className="mt-1 w-24 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <label className="mt-4 flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={includeAblation} onChange={(e) => setIncludeAblation(e.target.checked)} />
                  Include Adaptive w/o RAG ablation arm
                </label>
              </div>
              <button type="submit" disabled={busy} className="secondary-action px-3.5 py-1.5 text-xs">
                <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Initialize Protocol
              </button>
            </form>
          </div>

          {/* Add Blinded Case & Enroll Participant */}
          <div className="surface-card space-y-5 p-6">
            <div>
              <h2 className="text-base font-semibold">2. Cases &amp; Pseudonymous Enrollment</h2>
              <p className="text-xs muted-copy">De-identified cases hide reference labels during participant sessions.</p>
            </div>

            {selectedExpId ? (
              <>
                <form onSubmit={(e) => void handleAddCase(e)} className="space-y-3 border-b border-[var(--border)] pb-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide muted-copy">Add Study Case</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium" htmlFor="case-id-input">Case Identifier</label>
                      <input
                        id="case-id-input"
                        placeholder="e.g. CXR-STUDY-01"
                        value={caseIdInput}
                        onChange={(e) => setCaseIdInput(e.target.value)}
                        className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium" htmlFor="case-ref-select">Blinded Reference Label</label>
                      <select
                        id="case-ref-select"
                        value={caseRefLabel}
                        onChange={(e) => setCaseRefLabel(e.target.value as typeof caseRefLabel)}
                        className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
                      >
                        <option value="unlabelled">Unlabelled (Usability / Qualitative)</option>
                        <option value="positive">Positive</option>
                        <option value="negative">Negative</option>
                        <option value="indeterminate">Indeterminate</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium" htmlFor="case-ana-select">Link Existing Analysis (Optional)</label>
                    <select
                      id="case-ana-select"
                      value={caseAnalysisId}
                      onChange={(e) => setCaseAnalysisId(e.target.value)}
                      className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
                    >
                      <option value="">None (Unlinked vignette)</option>
                      {analyses.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.id.slice(0, 8)}... ({a.status})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium" htmlFor="case-summary-input">De-identified Clinical Vignette</label>
                    <input
                      id="case-summary-input"
                      placeholder="Brief symptoms & vitals (no PHI)"
                      value={caseSummary}
                      onChange={(e) => setCaseSummary(e.target.value)}
                      className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
                    />
                  </div>
                  <button type="submit" disabled={busy} className="secondary-action px-3.5 py-1.5 text-xs">
                    Add Study Case
                  </button>
                </form>

                <form onSubmit={(e) => void handleEnrollParticipant(e)} className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wide muted-copy">Enroll Participant</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium" htmlFor="pseudo-id-input">Pseudonymous ID</label>
                      <input
                        id="pseudo-id-input"
                        placeholder="e.g. RAD-P01"
                        value={pseudoId}
                        onChange={(e) => setPseudoId(e.target.value)}
                        className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium" htmlFor="qual-select">Qualification</label>
                      <select
                        id="qual-select"
                        value={qualification}
                        onChange={(e) => setQualification(e.target.value as typeof qualification)}
                        className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
                      >
                        <option value="usability_simulation">Usability Simulation (Non-Clinical)</option>
                        <option value="medical_trainee">Medical Trainee</option>
                        <option value="clinician">Clinician</option>
                        <option value="radiologist">Radiologist</option>
                      </select>
                    </div>
                  </div>
                  <label className="flex items-start gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={consentChecked}
                      onChange={(e) => setConsentChecked(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      Informed consent recorded: participant understands this is an unvalidated research prototype evaluation, not clinical decision care.
                    </span>
                  </label>
                  <button type="submit" disabled={busy || !consentChecked} className="primary-action px-3.5 py-1.5 text-xs disabled:opacity-50">
                    <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    Enroll &amp; Assign Order
                  </button>
                </form>
              </>
            ) : (
              <div className="flex items-center gap-2 text-xs muted-copy">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                Initialize an experiment protocol on the left before adding cases or enrolling participants.
              </div>
            )}
          </div>
        </section>
      ) : (
        <ClinicalAlert tone="neutral" title="Participant View Only">
          Experiment setup, reference labels, and aggregate comparisons are restricted to study reviewers and investigators to preserve blinding.
        </ClinicalAlert>
      )}
    </div>
  );
}

export default function EvaluationStudyPage() {
  return (
    <ProtectedRoute>
      <EvaluationStudyContent />
    </ProtectedRoute>
  );
}
