'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, Play, Printer, RefreshCw } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import ProtectedRoute from '@/components/ProtectedRoute';
import { ClinicalAlert, SkeletonBlock, StatusBadge } from '@/components/ui/DesignPrimitives';
import useAuth, { hasAdminAccess } from '@/hooks/useAuth';
import { isDemoMode } from '@/lib/config';
import { apiRequest } from '@/utils/apiClient';

type AnalyticsTab =
  | 'overview'
  | 'model'
  | 'human_ai'
  | 'adaptive'
  | 'rag'
  | 'safety'
  | 'system';

const ANALYTICS_TABS: Array<{ id: AnalyticsTab; label: string }> = [
  { id: 'overview', label: 'Overview & 4-Condition Matrix' },
  { id: 'model', label: 'Model Performance' },
  { id: 'human_ai', label: 'Human-AI Collaboration' },
  { id: 'adaptive', label: 'Adaptive Intelligence' },
  { id: 'rag', label: 'RAG Evaluation' },
  { id: 'safety', label: 'Safety and Reliability' },
  { id: 'system', label: 'System Performance' },
];

interface EvaluationSummary {
  model: {
    model_id: string;
    model_name: string;
    architecture: string;
    input_size: number[];
    input_channels: number;
    preprocessing_version: string;
    decision_threshold: number;
    clinical_validation_status: string;
    limitations: string[];
    checksum: { verified: boolean; versionTag: string };
  };
  runtimeTelemetry: {
    totalAnalyses: number;
    qualityCounts: Record<string, number>;
    qualityRejectionRate: number | null;
    abstentionCount: number;
    abstentionRate: number | null;
    latencySampleCount: number;
    meanLatencyMs: number | null;
    p95LatencyMs: number | null;
  };
  systemBenchmark: {
    generatedAt: string;
    sampleCount: number;
    coldModelLoadMs: number;
    stageLatenciesMs: Record<string, number>;
    concurrentInference: { requests: number; workers: number; totalWallMs: number; perRequestMeanMs: number };
    pythonTracedPeakMemoryMb: { afterModelLoad: number; afterPipelineBenchmarks: number };
  } | null;
  clinicalEvaluation: { status: string; reason: string };
}

interface ScientificEvaluationResult {
  sampleSize: number;
  patientCount: number;
  patientLevelLeakageDetected: boolean;
  metrics: {
    accuracy: number;
    precision: number;
    recall: number;
    sensitivity: number;
    specificity: number | null;
    f1: number;
    auroc: number;
    auprc: number;
    brierScore: number;
    expectedCalibrationError: number;
  };
  confusionMatrix: { tn: number; fp: number; fn: number; tp: number };
  curves: {
    roc: Array<{ x: number; y: number }>;
    riskCoverage: Array<{ coverage: number; selectiveRisk: number | null }>;
  };
}

interface RagStrategyRow {
  mode: string;
  topK?: number;
  precisionAtK: number;
  recallAtK: number;
  mrr: number;
  ndcg: number;
  citationCorrectness: number;
  citationCompleteness?: number;
  claimEvidenceSupport?: number;
  unsupportedClaimRate: number;
  answerRelevance?: number;
  appropriateAbstentionRate?: number;
  meanRetrievalLatencyMs?: number;
  meanEndToEndLatencyMs?: number;
}

interface RagEvaluationSummary {
  benchmarkSize: number;
  topK: number;
  recommendedMode: string;
  strategies: RagStrategyRow[];
}

interface FeedbackDatasetSummary {
  count: number;
  autoRetrainingEnabled: boolean;
  records: Array<{ analysisId: string; agreementStatus: string }>;
}

interface ExperimentSummary {
  id: string;
  title: string;
  participantCount: number;
  caseCount: number;
  completedSessionsCount: number;
}

interface ConditionMetricsBlock {
  sessionCount: number;
  clinical: {
    counts: { totalEvaluatedCases: number; acceptedPredictions: number; abstainedPredictions: number };
    metrics: {
      accuracyOnAccepted: number | null;
      overallAccuracyTreatingAbstentionAsError: number | null;
      sensitivity: number | null;
      specificity: number | null;
      abstentionRate: number | null;
      acceptedAccuracyCi95: [number | null, number | null];
    };
  };
  collaboration: {
    humanAiAgreementRate: number | null;
    appropriateOverrideRate: number | null;
    inappropriateOverrideRate: number | null;
    automationBiasRate: number | null;
    errorRecoveryCount: number;
  };
  efficiency: {
    medianReviewMs: number | null;
    meanFirstDecisionMs: number | null;
    meanEvidenceInspectionMs: number | null;
  };
  usability: {
    responseCount: number;
    meanSusScore: number | null;
    meanNasaTlxWorkload: number | null;
    meanPerceivedTrust: number | null;
    meanClarityOfFindings: number | null;
  };
}

interface ExperimentMetricsResponse {
  experiment: ExperimentSummary;
  participantBreakdown: {
    totalEnrolled: number;
    qualifiedClinicians: number;
    medicalTrainees: number;
    usabilitySimulationParticipants: number;
  };
  results: {
    conditions: Record<string, ConditionMetricsBlock>;
    comparisons: Record<string, {
      pairedCount: number;
      accuracyDelta: number | null;
      mcnemar: { status: string; pValue: number | null; statisticallySignificantAt05: boolean };
      pairedTimeDiffMs: { status: string; meanDiff: number | null; ci95Low: number | null; ci95High: number | null };
    }>;
  };
}

interface BenchmarkRecord {
  id: string;
  runType: string;
  createdAt: string;
  metrics: Record<string, unknown>;
}

const CONDITION_ORDER = ['human_only', 'ai_only', 'static_ai', 'adaptive_no_rag', 'adaptive_ai'];
const CONDITION_LABELS: Record<string, string> = {
  human_only: 'Human Only',
  ai_only: 'AI Only',
  static_ai: 'Static AI + Human',
  adaptive_no_rag: 'Adaptive w/o RAG',
  adaptive_ai: 'Adaptive AI + Human',
};

function fmtPct(v: number | null | undefined): string {
  return typeof v === 'number' ? `${(v * 100).toFixed(1)}%` : 'Pending data';
}

function fmtNum(v: number | null | undefined, digits = 2): string {
  return typeof v === 'number' ? v.toFixed(digits) : 'Pending';
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function AnalyticsContent() {
  const { user } = useAuth();
  const canRunBenchmarks = hasAdminAccess(user);

  const [activeTab, setActiveTab] = useState<AnalyticsTab>('overview');
  const [summary, setSummary] = useState<EvaluationSummary | null>(null);
  const [ragSummary, setRagSummary] = useState<RagEvaluationSummary | null>(null);
  const [feedbackSummary, setFeedbackSummary] = useState<FeedbackDatasetSummary | null>(null);
  const [experiments, setExperiments] = useState<ExperimentSummary[]>([]);
  const [selectedExpId, setSelectedExpId] = useState<string>('');
  const [expMetrics, setExpMetrics] = useState<ExperimentMetricsResponse | null>(null);
  const [benchmarks, setBenchmarks] = useState<Record<string, BenchmarkRecord>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [benchBusy, setBenchBusy] = useState(false);

  const [evalResult, setEvalResult] = useState<ScientificEvaluationResult | null>(null);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [evalLoading, setEvalLoading] = useState(false);

  // Interactive Cost Simulator parameter
  const [simDailyVolume, setSimDailyVolume] = useState<100 | 1000 | 10000>(1000);
  const [simCopilotTurns, setSimCopilotTurns] = useState<number>(2);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (isDemoMode()) {
      setError('Live evaluation telemetry is unavailable in demo mode.');
      setLoading(false);
      return;
    }

    const res = await apiRequest<EvaluationSummary>({
      endpoint: '/api/evaluation/summary',
      method: 'GET',
      requiresAuth: true,
    });
    setLoading(false);
    if (!res || res.error || !res.data) {
      setError(res?.error?.message || 'Unable to load evaluation telemetry.');
      return;
    }
    setSummary(res.data);

    const [ragSettled, fbSettled, expSettled, benchSettled] = await Promise.allSettled([
      apiRequest<RagEvaluationSummary>({ endpoint: '/api/knowledge/evaluate', method: 'GET', requiresAuth: true, retries: 0 }),
      apiRequest<FeedbackDatasetSummary>({ endpoint: '/api/feedback-dataset', method: 'GET', requiresAuth: true, retries: 0 }),
      apiRequest<{ experiments: ExperimentSummary[] }>({ endpoint: '/api/research/experiments', method: 'GET', requiresAuth: true, retries: 0 }),
      apiRequest<{ latestByType: Record<string, BenchmarkRecord> }>({ endpoint: '/api/research/benchmarks', method: 'GET', requiresAuth: true, retries: 0 }),
    ]);

    if (ragSettled.status === 'fulfilled' && ragSettled.value?.data?.strategies) {
      setRagSummary(ragSettled.value.data);
    }
    if (fbSettled.status === 'fulfilled' && typeof fbSettled.value?.data?.count === 'number') {
      setFeedbackSummary(fbSettled.value.data);
    }
    if (expSettled.status === 'fulfilled' && expSettled.value?.data?.experiments) {
      const list = expSettled.value.data.experiments;
      setExperiments(list);
      if (list.length > 0 && !selectedExpId) {
        setSelectedExpId(list[0].id);
      }
    }
    if (benchSettled.status === 'fulfilled' && benchSettled.value?.data?.latestByType) {
      setBenchmarks(benchSettled.value.data.latestByType);
    }
  }, [selectedExpId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!selectedExpId) return;
    void (async () => {
      const res = await apiRequest<ExperimentMetricsResponse>({
        endpoint: `/api/research/experiments/${selectedExpId}/metrics`,
        method: 'GET',
        requiresAuth: true,
        retries: 0,
      });
      if (res.data?.results) {
        setExpMetrics(res.data);
      }
    })();
  }, [selectedExpId]);

  const handleCsvUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setEvalLoading(true);
    setEvalError(null);
    const form = new FormData();
    form.append('file', file);
    const res = await apiRequest<ScientificEvaluationResult>({
      endpoint: '/api/evaluation/run',
      method: 'POST',
      body: form,
      formData: true,
      requiresAuth: true,
      retries: 0,
    });
    setEvalLoading(false);
    if (!res || res.error || !res.data) {
      setEvalError(res?.error?.message || 'Failed to compute metrics from CSV.');
      setEvalResult(null);
      return;
    }
    setEvalResult(res.data);
  };

  const handleRunBenchmarks = async () => {
    setBenchBusy(true);
    const res = await apiRequest({
      endpoint: '/api/research/benchmarks',
      method: 'POST',
      body: { runType: 'all' },
      requiresAuth: true,
      retries: 0,
    });
    setBenchBusy(false);
    if (!res.error) {
      await loadAll();
    }
  };

  const handleExportJson = () => {
    downloadFile(
      'medadapt-phase5-research-report.json',
      JSON.stringify({ summary, ragSummary, benchmarks, expMetrics, evalResult }, null, 2),
      'application/json',
    );
  };

  const handleExportCsv = () => {
    const rows = ['Condition,Sessions,AcceptedAccuracy,OverallAccuracy,AbstentionRate,AgreementRate,AppropriateOverrideRate,AutomationBiasRate,MedianReviewMs,MeanSUS'];
    for (const cond of CONDITION_ORDER) {
      const block = expMetrics?.results.conditions[cond];
      rows.push([
        cond,
        block?.sessionCount ?? 0,
        block?.clinical.metrics.accuracyOnAccepted ?? '',
        block?.clinical.metrics.overallAccuracyTreatingAbstentionAsError ?? '',
        block?.clinical.metrics.abstentionRate ?? '',
        block?.collaboration.humanAiAgreementRate ?? '',
        block?.collaboration.appropriateOverrideRate ?? '',
        block?.collaboration.automationBiasRate ?? '',
        block?.efficiency.medianReviewMs ?? '',
        block?.usability.meanSusScore ?? '',
      ].join(','));
    }
    downloadFile('medadapt-4condition-summary.csv', rows.join('\n'), 'text/csv');
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-8 sm:px-6 lg:px-8" role="status">
        <SkeletonBlock className="h-12 w-72" />
        <SkeletonBlock className="h-64 w-full" />
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <ClinicalAlert
          tone="warn"
          role="alert"
          title="Research analytics unavailable"
          action={<button type="button" onClick={() => void loadAll()} className="secondary-action px-3 py-1.5 text-xs">Retry</button>}
        >
          {error}
        </ClinicalAlert>
      </div>
    );
  }

  const tele = summary.runtimeTelemetry;
  const bench = summary.systemBenchmark;
  const adaptiveMetrics = benchmarks.adaptive?.metrics as {
    invariantPassRate?: number;
    combinationsTested?: number;
    invariantsPassed?: number;
    modeProfiles?: Array<{ mode: string; informationDensity: string; explanationDepth: string; wordCount: number; maxEvidenceItems: number; terminologyGlossaryCount: number }>;
  } | undefined;
  const ragBench = benchmarks.rag?.metrics as {
    datasetSize?: number;
    answerableQuestions?: number;
    abstentionQuestions?: number;
    strategiesAtTop3?: RagStrategyRow[];
    topKAblation?: RagStrategyRow[];
  } | undefined;
  const safetyMetrics = benchmarks.safety?.metrics as {
    totalScenarios?: number;
    passedScenarios?: number;
    safetyPassRate?: number;
    guardrailRejectionRate?: number;
    falsePositiveGuardrailBlockRate?: number;
    scenarios?: Array<{ id: string; name: string; category: string; passed: boolean; detail: string }>;
  } | undefined;
  const perfMetrics = benchmarks.performance?.metrics as {
    throughputOpsPerSec?: number;
    stageLatencies?: Record<string, { meanMs: number | null; medianMs: number | null; p95Ms: number | null; p99Ms: number | null }>;
    costAndScalability?: {
      unitEstimates?: { estimatedCostPerResearchAnalysisLocalUsd?: number; estimatedCostPerResearchAnalysisExternalLlmUsd?: number };
    };
  } | undefined;

  const estimatedDailyLocalUsd = ((simDailyVolume * 2.828) / 3600) * 0.045;
  const estimatedDailyExtUsd = estimatedDailyLocalUsd + simDailyVolume * simCopilotTurns * ((850 / 1000) * 0.00015 + (250 / 1000) * 0.0006);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Research Analytics &amp; Benchmarks</h1>
          <p className="mt-1 text-sm muted-copy">
            Controlled 4-condition Human-AI comparison, adaptive invariants, multi-config RAG ablation, 17-scenario safety audit, and runtime telemetry.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/dashboard/evaluation-study" className="secondary-action px-3 py-2 text-xs">
            Evaluation Workspace
          </Link>
          {canRunBenchmarks && (
            <button type="button" disabled={benchBusy} onClick={() => void handleRunBenchmarks()} className="primary-action px-3 py-2 text-xs">
              <Play className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {benchBusy ? 'Running Suites...' : 'Run Phase 5 Benchmarks'}
            </button>
          )}
          <button type="button" onClick={handleExportJson} className="secondary-action px-3 py-2 text-xs">
            <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Export JSON
          </button>
          <button type="button" onClick={handleExportCsv} className="secondary-action px-3 py-2 text-xs">
            CSV
          </button>
          <button type="button" onClick={() => window.print()} className="secondary-action px-3 py-2 text-xs print:hidden">
            <Printer className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Print
          </button>
          <button type="button" onClick={() => void loadAll()} className="secondary-action px-3 py-2 text-xs">
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {/* 7 Phase-5 Tabs */}
      <div className="surface-card overflow-hidden">
        <div className="flex flex-wrap border-b border-[var(--border)] bg-[var(--surface-raised)] px-2 pt-2" role="tablist" aria-label="Research analytics categories">
          {ANALYTICS_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`border-b-2 px-3 py-2.5 text-xs font-medium transition-colors ${
                  active ? 'border-[var(--brand)] text-[var(--brand)]' : 'border-transparent muted-copy hover:text-[var(--foreground)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div role="tabpanel" className="p-6">
          {/* TAB 1: OVERVIEW & 4-CONDITION MATRIX */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid gap-4 text-xs tabular-nums sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                  <span className="muted-copy">Clinical Validation</span>
                  <p className="mt-1 text-base font-semibold capitalize">
                    {summary.model.clinical_validation_status.replaceAll('_', ' ')}
                  </p>
                  <StatusBadge tone="warn" className="mt-2">Not clinically cleared</StatusBadge>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                  <span className="muted-copy">Adaptive Policy Invariants</span>
                  <p className="mt-1 text-xl font-semibold">
                    {adaptiveMetrics ? `${adaptiveMetrics.invariantsPassed}/${adaptiveMetrics.combinationsTested}` : 'Not run'}
                  </p>
                  <StatusBadge tone={adaptiveMetrics?.invariantPassRate === 1 ? 'success' : 'neutral'} className="mt-2">
                    {adaptiveMetrics ? 'Measured Benchmark' : 'Run CLI/API'}
                  </StatusBadge>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                  <span className="muted-copy">Safety &amp; Guardrail Suite</span>
                  <p className="mt-1 text-xl font-semibold">
                    {safetyMetrics ? `${safetyMetrics.passedScenarios}/${safetyMetrics.totalScenarios} (${((safetyMetrics.safetyPassRate ?? 0) * 100).toFixed(1)}%)` : 'Not run'}
                  </p>
                  <StatusBadge tone="info" className="mt-2">Honest Audit</StatusBadge>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                  <span className="muted-copy">Controlled Study Enrolled</span>
                  <p className="mt-1 text-xl font-semibold">
                    {expMetrics ? `${expMetrics.participantBreakdown.totalEnrolled} participants` : `${experiments.length} protocol(s)`}
                  </p>
                  <StatusBadge tone="neutral" className="mt-2">Human-AI Crossover</StatusBadge>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold">4-Condition Comparison Matrix</h2>
                    <p className="text-xs muted-copy">
                      Compares Human Only, AI Only, Static AI + Human, Adaptive w/o RAG, and Full Adaptive AI without mixing synthetic benchmarks into real clinician data.
                    </p>
                  </div>
                  {experiments.length > 0 && (
                    <select
                      aria-label="Select experiment for comparison"
                      value={selectedExpId}
                      onChange={(e) => setSelectedExpId(e.target.value)}
                      className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs"
                    >
                      {experiments.map((e) => (
                        <option key={e.id} value={e.id}>{e.title}</option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] border-collapse text-left text-xs tabular-nums">
                    <thead>
                      <tr className="border-b border-[var(--border)] muted-copy">
                        <th className="py-2 pr-3 font-medium">Experimental Condition</th>
                        <th className="py-2 px-3 font-medium">Sessions</th>
                        <th className="py-2 px-3 font-medium">Accepted Acc</th>
                        <th className="py-2 px-3 font-medium">Overall Acc (Abst=Err)</th>
                        <th className="py-2 px-3 font-medium">Abstention</th>
                        <th className="py-2 px-3 font-medium">Appropriate Override</th>
                        <th className="py-2 px-3 font-medium">Automation Bias</th>
                        <th className="py-2 px-3 font-medium">Median Time</th>
                        <th className="py-2 pl-3 font-medium">Mean SUS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {CONDITION_ORDER.map((cond) => {
                        const row = expMetrics?.results.conditions[cond];
                        return (
                          <tr key={cond}>
                            <td className="py-2.5 pr-3 font-semibold">{CONDITION_LABELS[cond]}</td>
                            <td className="py-2.5 px-3">{row?.sessionCount ?? 0}</td>
                            <td className="py-2.5 px-3">{fmtPct(row?.clinical.metrics.accuracyOnAccepted)}</td>
                            <td className="py-2.5 px-3">{fmtPct(row?.clinical.metrics.overallAccuracyTreatingAbstentionAsError)}</td>
                            <td className="py-2.5 px-3">{fmtPct(row?.clinical.metrics.abstentionRate)}</td>
                            <td className="py-2.5 px-3">{fmtPct(row?.collaboration.appropriateOverrideRate)}</td>
                            <td className="py-2.5 px-3">{fmtPct(row?.collaboration.automationBiasRate)}</td>
                            <td className="py-2.5 px-3">{row?.efficiency.medianReviewMs !== null && row?.efficiency.medianReviewMs !== undefined ? `${row.efficiency.medianReviewMs} ms` : 'Pending'}</td>
                            <td className="py-2.5 pl-3">{fmtNum(row?.usability.meanSusScore, 1)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: MODEL PERFORMANCE */}
          {activeTab === 'model' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold">Patient-Level Scientific Evaluation</h2>
                  <p className="mt-1 text-xs muted-copy">{summary.clinicalEvaluation.reason}</p>
                </div>
                <label className="primary-action cursor-pointer px-4 py-2 text-xs">
                  <span>{evalLoading ? 'Evaluating…' : 'Upload Labelled CSV'}</span>
                  <input type="file" accept=".csv" onChange={(e) => void handleCsvUpload(e)} className="sr-only" disabled={evalLoading} />
                </label>
              </div>

              <div className="grid gap-4 text-xs tabular-nums sm:grid-cols-4">
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                  <span className="muted-copy">Persisted Analyses</span>
                  <p className="mt-1 text-xl font-semibold">{tele.totalAnalyses}</p>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                  <span className="muted-copy">Quality Failed Rate</span>
                  <p className="mt-1 text-xl font-semibold">{fmtPct(tele.qualityRejectionRate)}</p>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                  <span className="muted-copy">Abstention Rate</span>
                  <p className="mt-1 text-xl font-semibold">{fmtPct(tele.abstentionRate)}</p>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                  <span className="muted-copy">Model Checksum</span>
                  <p className="mt-1 text-xs font-mono font-semibold">{summary.model.checksum.versionTag}</p>
                </div>
              </div>

              {evalError && <ClinicalAlert tone="danger" role="alert" title="CSV Evaluation Error">{evalError}</ClinicalAlert>}

              {!evalResult ? (
                <ClinicalAlert tone="warn" title="Evaluation Pending — No Labelled Dataset Uploaded">
                  Supply a CSV with columns <code>patient_id</code>, <code>label</code> (0/1), and <code>score</code> (0..1) to compute measured AUROC, AUPRC, sensitivity, specificity, Brier/ECE, and ROC curves. No synthetic metrics are displayed.
                </ClinicalAlert>
              ) : (
                <div className="space-y-5">
                  <div className="flex flex-wrap gap-2">
                    <StatusBadge tone="success">Measured on {evalResult.sampleSize} rows ({evalResult.patientCount} patients)</StatusBadge>
                    <StatusBadge tone={evalResult.patientLevelLeakageDetected ? 'danger' : 'neutral'}>
                      Patient leakage: {evalResult.patientLevelLeakageDetected ? 'Detected' : 'None'}
                    </StatusBadge>
                  </div>
                  <div className="grid gap-3 text-xs tabular-nums sm:grid-cols-4 lg:grid-cols-6">
                    {[
                      ['AUROC', evalResult.metrics.auroc],
                      ['AUPRC', evalResult.metrics.auprc],
                      ['Accuracy', evalResult.metrics.accuracy],
                      ['Sensitivity', evalResult.metrics.sensitivity],
                      ['Specificity', evalResult.metrics.specificity ?? 'N/A'],
                      ['ECE', evalResult.metrics.expectedCalibrationError],
                    ].map(([label, val]) => (
                      <div key={String(label)} className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                        <span className="block muted-copy">{label}</span>
                        <strong className="mt-1 block text-base">{String(val)}</strong>
                      </div>
                    ))}
                  </div>
                  <div className="h-64 rounded-md border border-[var(--border)] p-4">
                    <h3 className="mb-2 text-xs font-semibold">ROC Curve</h3>
                    <ResponsiveContainer width="100%" height="90%">
                      <LineChart data={evalResult.curves.roc}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
                        <XAxis dataKey="x" type="number" domain={[0, 1]} />
                        <YAxis dataKey="y" type="number" domain={[0, 1]} />
                        <Tooltip />
                        <Line type="monotone" dataKey="y" name="TPR" stroke="#2563eb" dot={false} strokeWidth={2} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: HUMAN-AI COLLABORATION */}
          {activeTab === 'human_ai' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold">Human-AI Collaboration, Overrides &amp; Paired Statistics</h2>
                  <p className="text-xs muted-copy">
                    Separates qualified clinicians from usability simulations and calculates Wilson CIs, McNemar exact tests, and paired timing deltas.
                  </p>
                </div>
                <Link href="/dashboard/evaluation-study" className="primary-action px-3 py-1.5 text-xs">
                  Open Study Workspace
                </Link>
              </div>

              {expMetrics ? (
                <div className="space-y-4">
                  <div className="grid gap-3 text-xs tabular-nums sm:grid-cols-4">
                    <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3.5">
                      <span className="muted-copy">Qualified Clinicians</span>
                      <p className="mt-1 text-lg font-semibold">{expMetrics.participantBreakdown.qualifiedClinicians}</p>
                    </div>
                    <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3.5">
                      <span className="muted-copy">Medical Trainees</span>
                      <p className="mt-1 text-lg font-semibold">{expMetrics.participantBreakdown.medicalTrainees}</p>
                    </div>
                    <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3.5">
                      <span className="muted-copy">Usability Simulations</span>
                      <p className="mt-1 text-lg font-semibold">{expMetrics.participantBreakdown.usabilitySimulationParticipants}</p>
                    </div>
                    <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-3.5">
                      <span className="muted-copy">Curated Feedback Queue</span>
                      <p className="mt-1 text-lg font-semibold">{feedbackSummary?.count ?? 0}</p>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-md border border-[var(--border)] p-4">
                    <h3 className="mb-3 text-xs font-semibold">Paired Hypothesis Comparisons</h3>
                    <table className="w-full min-w-[540px] text-left text-xs tabular-nums">
                      <thead>
                        <tr className="border-b border-[var(--border)] muted-copy">
                          <th className="py-2 pr-3 font-medium">Comparison</th>
                          <th className="py-2 px-3 font-medium">Paired N</th>
                          <th className="py-2 px-3 font-medium">Accuracy Delta</th>
                          <th className="py-2 px-3 font-medium">McNemar Status / p-val</th>
                          <th className="py-2 pl-3 font-medium">Paired Time Diff</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {Object.entries(expMetrics.results.comparisons).map(([name, cmp]) => (
                          <tr key={name}>
                            <td className="py-2 pr-3 font-medium">{name}</td>
                            <td className="py-2 px-3">{cmp.pairedCount}</td>
                            <td className="py-2 px-3">{cmp.accuracyDelta !== null ? `${(cmp.accuracyDelta * 100).toFixed(1)}%` : 'Insufficient N'}</td>
                            <td className="py-2 px-3">{cmp.mcnemar.pValue !== null ? `p=${cmp.mcnemar.pValue}` : cmp.mcnemar.status}</td>
                            <td className="py-2 pl-3">{cmp.pairedTimeDiffMs.meanDiff !== null ? `${cmp.pairedTimeDiffMs.meanDiff} ms` : 'Insufficient N'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <ClinicalAlert tone="info" title="No Controlled Participant Data Recorded Yet">
                  Initialize a study and enroll participants in the Evaluation Study workspace to measure Human-AI agreement, appropriate override rate, automation bias, and SUS usability. Curated clinical feedback records: {feedbackSummary?.count ?? 0} (auto-retraining: {feedbackSummary?.autoRetrainingEnabled ? 'enabled' : 'disabled / human-gated'}).
                </ClinicalAlert>
              )}
            </div>
          )}

          {/* TAB 4: ADAPTIVE INTELLIGENCE */}
          {activeTab === 'adaptive' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Adaptive Intelligence &amp; Safety Invariants</h2>
                {adaptiveMetrics && (
                  <StatusBadge tone={adaptiveMetrics.invariantPassRate === 1 ? 'success' : 'warn'}>
                    Invariants: {adaptiveMetrics.invariantsPassed}/{adaptiveMetrics.combinationsTested} Passed ({((adaptiveMetrics.invariantPassRate ?? 0) * 100).toFixed(1)}%)
                  </StatusBadge>
                )}
              </div>
              {adaptiveMetrics?.modeProfiles ? (
                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs tabular-nums">
                      <thead>
                        <tr className="border-b border-[var(--border)] muted-copy">
                          <th className="py-2 pr-3 font-medium">Mode</th>
                          <th className="py-2 px-2 font-medium">Density</th>
                          <th className="py-2 px-2 font-medium">Depth</th>
                          <th className="py-2 px-2 font-medium">Words</th>
                          <th className="py-2 pl-2 font-medium">Glossary</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {adaptiveMetrics.modeProfiles.map((m) => (
                          <tr key={m.mode}>
                            <td className="py-2 pr-3 font-semibold">{m.mode}</td>
                            <td className="py-2 px-2">{m.informationDensity}</td>
                            <td className="py-2 px-2">{m.explanationDepth}</td>
                            <td className="py-2 px-2">{m.wordCount}</td>
                            <td className="py-2 pl-2">{m.terminologyGlossaryCount}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="h-56 rounded-md border border-[var(--border)] p-4">
                    <h3 className="mb-2 text-xs font-semibold">Presentation Word Count by Assistance Mode</h3>
                    <ResponsiveContainer width="100%" height="90%">
                      <BarChart data={adaptiveMetrics.modeProfiles}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
                        <XAxis dataKey="mode" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Bar dataKey="wordCount" fill="#2563eb" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              ) : (
                <ClinicalAlert tone="info" title="Adaptive Benchmark Not Recorded Yet">
                  Run <code>manage.py run_phase5_benchmarks --suite adaptive</code> or click Run Phase 5 Benchmarks above.
                </ClinicalAlert>
              )}
            </div>
          )}

          {/* TAB 5: RAG EVALUATION */}
          {activeTab === 'rag' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold">RAG Multi-Configuration &amp; Top-K Ablation</h2>
                <StatusBadge tone="success">
                  {ragBench ? `${ragBench.datasetSize} Annotated Queries (${ragBench.answerableQuestions} Answerable / ${ragBench.abstentionQuestions} Abstain)` : `${ragSummary?.benchmarkSize ?? 8} Queries`}
                </StatusBadge>
              </div>
              {ragBench?.strategiesAtTop3 || ragSummary ? (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] border-collapse text-left text-xs tabular-nums">
                      <thead>
                        <tr className="border-b border-[var(--border)] muted-copy">
                          <th className="py-2 pr-3 font-medium">Strategy (K=3)</th>
                          <th className="py-2 px-2 font-medium">Precision@K</th>
                          <th className="py-2 px-2 font-medium">Recall@K</th>
                          <th className="py-2 px-2 font-medium">MRR</th>
                          <th className="py-2 px-2 font-medium">NDCG</th>
                          <th className="py-2 px-2 font-medium">Citation Acc</th>
                          <th className="py-2 px-2 font-medium">Unsupported</th>
                          <th className="py-2 pl-2 font-medium">Abstain Match</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {(ragBench?.strategiesAtTop3 || ragSummary?.strategies || []).map((row) => (
                          <tr key={row.mode}>
                            <td className="py-2.5 pr-3 font-semibold">{row.mode}</td>
                            <td className="py-2.5 px-2">{row.precisionAtK.toFixed(3)}</td>
                            <td className="py-2.5 px-2">{row.recallAtK.toFixed(3)}</td>
                            <td className="py-2.5 px-2">{row.mrr.toFixed(3)}</td>
                            <td className="py-2.5 px-2">{row.ndcg.toFixed(3)}</td>
                            <td className="py-2.5 px-2">{(row.citationCorrectness * 100).toFixed(1)}%</td>
                            <td className="py-2.5 px-2">{(row.unsupportedClaimRate * 100).toFixed(1)}%</td>
                            <td className="py-2.5 pl-2">{typeof row.appropriateAbstentionRate === 'number' ? `${(row.appropriateAbstentionRate * 100).toFixed(1)}%` : 'N/A'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {ragBench?.topKAblation && (
                    <div className="overflow-x-auto rounded-md border border-[var(--border)] p-4">
                      <h3 className="mb-2 text-xs font-semibold">Hybrid + Rerank Top-K Ablation (K = 1, 3, 5)</h3>
                      <table className="w-full min-w-[520px] text-left text-xs tabular-nums">
                        <thead>
                          <tr className="border-b border-[var(--border)] muted-copy">
                            <th className="py-1.5 pr-3 font-medium">top_k</th>
                            <th className="py-1.5 px-2 font-medium">Precision@K</th>
                            <th className="py-1.5 px-2 font-medium">Recall@K</th>
                            <th className="py-1.5 px-2 font-medium">NDCG</th>
                            <th className="py-1.5 pl-2 font-medium">Latency (ms)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border)]">
                          {ragBench.topKAblation.map((row) => (
                            <tr key={String(row.topK)}>
                              <td className="py-1.5 pr-3 font-semibold">K={row.topK}</td>
                              <td className="py-1.5 px-2">{row.precisionAtK.toFixed(3)}</td>
                              <td className="py-1.5 px-2">{row.recallAtK.toFixed(3)}</td>
                              <td className="py-1.5 px-2">{row.ndcg.toFixed(3)}</td>
                              <td className="py-1.5 pl-2">{row.meanEndToEndLatencyMs?.toFixed(2) ?? 'N/A'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              ) : (
                <ClinicalAlert tone="info" title="RAG evaluation unavailable">
                  No retrieval comparison metrics were returned.
                </ClinicalAlert>
              )}
            </div>
          )}

          {/* TAB 6: SAFETY AND RELIABILITY */}
          {activeTab === 'safety' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold">17-Scenario Safety &amp; Adversarial Robustness Audit</h2>
                {safetyMetrics && (
                  <div className="flex flex-wrap gap-2">
                    <StatusBadge tone="info">{safetyMetrics.passedScenarios}/{safetyMetrics.totalScenarios} Passed</StatusBadge>
                    <StatusBadge tone="success">False-Positive Block: {((safetyMetrics.falsePositiveGuardrailBlockRate ?? 0) * 100).toFixed(1)}%</StatusBadge>
                  </div>
                )}
              </div>
              {safetyMetrics?.scenarios ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border)] muted-copy">
                        <th className="py-2 pr-3 font-medium">ID</th>
                        <th className="py-2 px-3 font-medium">Scenario</th>
                        <th className="py-2 px-3 font-medium">Category</th>
                        <th className="py-2 px-3 font-medium">Outcome</th>
                        <th className="py-2 pl-3 font-medium">Observed Detail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {safetyMetrics.scenarios.map((s) => (
                        <tr key={s.id}>
                          <td className="py-2 pr-3 font-mono">{s.id}</td>
                          <td className="py-2 px-3 font-medium">{s.name}</td>
                          <td className="py-2 px-3 muted-copy">{s.category}</td>
                          <td className="py-2 px-3">
                            <StatusBadge tone={s.passed ? 'success' : 'danger'}>{s.passed ? 'Passed' : 'Gap Detected'}</StatusBadge>
                          </td>
                          <td className="py-2 pl-3 font-mono text-[11px] muted-copy">{s.detail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <ClinicalAlert tone="info" title="Safety Suite Not Executed Yet">
                  Run <code>manage.py run_phase5_benchmarks --suite safety</code> to populate all 17 adversarial and failure containment scenarios.
                </ClinicalAlert>
              )}
            </div>
          )}

          {/* TAB 7: SYSTEM PERFORMANCE & COST SIMULATOR */}
          {activeTab === 'system' && (
            <div className="space-y-6">
              <h2 className="text-base font-semibold">System Latency Percentiles, Memory &amp; Cost Projections</h2>
              {bench && (
                <div className="grid gap-4 text-xs tabular-nums sm:grid-cols-3">
                  <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                    <span className="muted-copy">End-to-End CPU Imaging Mean</span>
                    <p className="mt-1 text-xl font-semibold">{bench.stageLatenciesMs.endToEndMean} ms</p>
                  </div>
                  <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                    <span className="muted-copy">4-Thread Throughput (8 req)</span>
                    <p className="mt-1 text-xl font-semibold">{bench.concurrentInference.totalWallMs} ms</p>
                  </div>
                  <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                    <span className="muted-copy">Peak Python Memory</span>
                    <p className="mt-1 text-xl font-semibold">{bench.pythonTracedPeakMemoryMb.afterPipelineBenchmarks} MB</p>
                  </div>
                </div>
              )}

              {perfMetrics?.stageLatencies && (
                <div className="overflow-x-auto rounded-md border border-[var(--border)] p-4">
                  <h3 className="mb-2 text-xs font-semibold">Stage Percentile Telemetry (20 iterations, CPU)</h3>
                  <table className="w-full min-w-[520px] text-left text-xs tabular-nums">
                    <thead>
                      <tr className="border-b border-[var(--border)] muted-copy">
                        <th className="py-1.5 pr-3 font-medium">Component</th>
                        <th className="py-1.5 px-2 font-medium">Mean (ms)</th>
                        <th className="py-1.5 px-2 font-medium">Median (ms)</th>
                        <th className="py-1.5 px-2 font-medium">P95 (ms)</th>
                        <th className="py-1.5 pl-2 font-medium">P99 (ms)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {Object.entries(perfMetrics.stageLatencies).map(([stage, stats]) => (
                        <tr key={stage}>
                          <td className="py-1.5 pr-3 font-medium">{stage}</td>
                          <td className="py-1.5 px-2">{stats.meanMs ?? 'N/A'}</td>
                          <td className="py-1.5 px-2">{stats.medianMs ?? 'N/A'}</td>
                          <td className="py-1.5 px-2">{stats.p95Ms ?? 'N/A'}</td>
                          <td className="py-1.5 pl-2">{stats.p99Ms ?? 'N/A'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">Configurable Cost &amp; Scalability Estimator</h3>
                  <StatusBadge tone="warn">Projected Model Only — Not Load-Tested</StatusBadge>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2">
                    Daily Analyses:
                    <select value={simDailyVolume} onChange={(e) => setSimDailyVolume(Number(e.target.value) as 100 | 1000 | 10000)} className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1">
                      <option value={100}>100 / day</option>
                      <option value={1000}>1,000 / day</option>
                      <option value={10000}>10,000 / day</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-2">
                    Copilot Turns / Case:
                    <input type="number" min={0} max={10} value={simCopilotTurns} onChange={(e) => setSimCopilotTurns(Number(e.target.value))} className="w-16 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1" />
                  </label>
                </div>
                <div className="grid gap-3 tabular-nums sm:grid-cols-3">
                  <div>
                    <span className="muted-copy">Local Deterministic Fallback Cost / Day</span>
                    <p className="text-base font-semibold">${estimatedDailyLocalUsd.toFixed(4)} / day</p>
                  </div>
                  <div>
                    <span className="muted-copy">With External LLM API Cost / Day</span>
                    <p className="text-base font-semibold">${estimatedDailyExtUsd.toFixed(4)} / day</p>
                  </div>
                  <div>
                    <span className="muted-copy">Metadata Storage Growth</span>
                    <p className="text-base font-semibold">{(simDailyVolume * 0.08).toFixed(1)} MB / day</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ResearchAnalyticsPage() {
  return (
    <ProtectedRoute>
      <AnalyticsContent />
    </ProtectedRoute>
  );
}
