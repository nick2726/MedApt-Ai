'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookCheck,
  CheckCircle2,
  Cpu,
  Database,
  FileSpreadsheet,
  Gauge,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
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
import { apiRequest } from '@/utils/apiClient';
import { isDemoMode } from '@/lib/config';

interface EvaluationSummary {
  model: {
    model_id: string;
    model_name: string;
    architecture: string;
    input_size: number[];
    input_channels: number;
    preprocessing_version: string;
    decision_threshold: number;
    training_provenance_status: string;
    clinical_validation_status: string;
    limitations: string[];
    checksum: {
      verified: boolean;
      sha256: string | null;
      versionTag: string;
      sizeBytes: number;
    };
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
    concurrentInference: {
      requests: number;
      workers: number;
      totalWallMs: number;
      perRequestMeanMs: number;
    };
    pythonTracedPeakMemoryMb: {
      afterModelLoad: number;
      afterPipelineBenchmarks: number;
    };
  } | null;
  clinicalEvaluation: {
    status: string;
    reason: string;
  };
}

interface CurvePoint {
  x: number;
  y: number;
  threshold?: number;
}

interface ScientificEvaluationResult {
  status: string;
  seed: number;
  patientLevelLeakageDetected: boolean;
  sampleSize: number;
  patientCount: number;
  metrics: {
    accuracy: number;
    precision: number;
    recall: number;
    sensitivity: number;
    specificity: number | null;
    f1: number;
    auroc: number;
    auprc: number;
    falsePositiveRate: number | null;
    falseNegativeRate: number | null;
    brierScore: number;
    expectedCalibrationError: number;
  };
  confusionMatrix: { tn: number; fp: number; fn: number; tp: number };
  curves: {
    roc: CurvePoint[];
    precisionRecall: CurvePoint[];
    calibration: Array<{ lower: number; upper: number; count: number; meanScore: number | null; observedRate: number | null }>;
    riskCoverage: Array<{ margin: number; coverage: number; abstentionRate: number; selectiveAccuracy: number | null; selectiveRisk: number | null }>;
  };
}

interface RagStrategyMetric {
  mode: string;
  precisionAtK: number;
  recallAtK: number;
  mrr: number;
  ndcg: number;
  citationCorrectness: number;
  citationCompleteness?: number;
  claimEvidenceSupport?: number;
  unsupportedClaimRate: number;
  answerRelevance?: number;
  abstentionAppropriateness?: number;
  meanRetrievalLatencyMs?: number;
  meanEndToEndLatencyMs?: number;
}

interface RagEvaluationSummary {
  status: string;
  benchmarkSize: number;
  topK: number;
  recommendedMode: string;
  strategies: RagStrategyMetric[];
}

interface FeedbackDatasetSummary {
  count: number;
  autoRetrainingEnabled: boolean;
  records: Array<{
    analysisId: string;
    agreementStatus: string;
    createdAt?: string;
  }>;
}

function EvaluationDashboardContent() {
  const [summary, setSummary] = useState<EvaluationSummary | null>(null);
  const [ragSummary, setRagSummary] = useState<RagEvaluationSummary | null>(null);
  const [feedbackSummary, setFeedbackSummary] = useState<FeedbackDatasetSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [evalResult, setEvalResult] = useState<ScientificEvaluationResult | null>(null);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [evalLoading, setEvalLoading] = useState(false);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (isDemoMode()) {
      setError('Live evaluation telemetry is unavailable in demo mode. Connect to the Django API to inspect model provenance and benchmarks.');
      setLoading(false);
      return;
    }

    const response = await apiRequest<EvaluationSummary>({
      endpoint: '/api/evaluation/summary',
      method: 'GET',
      requiresAuth: true,
    });
    setLoading(false);
    if (!response || response.error || !response.data) {
      setError(response?.error?.message || 'Unable to load evaluation summary.');
      return;
    }
    setSummary(response.data);

    // Non-blocking secondary telemetry calls (RAG benchmark & HITL feedback governance)
    const [ragSettled, feedbackSettled] = await Promise.allSettled([
      apiRequest<RagEvaluationSummary>({
        endpoint: '/api/knowledge/evaluate',
        method: 'GET',
        requiresAuth: true,
        retries: 0,
      }),
      apiRequest<FeedbackDatasetSummary>({
        endpoint: '/api/feedback-dataset',
        method: 'GET',
        requiresAuth: true,
        retries: 0,
      }),
    ]);

    if (
      ragSettled.status === 'fulfilled'
      && ragSettled.value?.data
      && Array.isArray(ragSettled.value.data.strategies)
    ) {
      setRagSummary(ragSettled.value.data);
    }
    if (
      feedbackSettled.status === 'fulfilled'
      && feedbackSettled.value?.data
      && typeof feedbackSettled.value.data.count === 'number'
    ) {
      setFeedbackSummary(feedbackSettled.value.data);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const handleCsvUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setEvalLoading(true);
    setEvalError(null);
    const form = new FormData();
    form.append('file', file);
    const response = await apiRequest<ScientificEvaluationResult>({
      endpoint: '/api/evaluation/run',
      method: 'POST',
      body: form,
      formData: true,
      requiresAuth: true,
      retries: 0,
    });
    setEvalLoading(false);
    if (!response || response.error || !response.data) {
      setEvalError(response?.error?.message || 'Failed to compute evaluation metrics from CSV.');
      setEvalResult(null);
      return;
    }
    setEvalResult(response.data);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8" role="status" aria-label="Loading model evaluation telemetry">
        <SkeletonBlock className="h-14 w-96" />
        <SkeletonBlock className="h-44 w-full" />
        <div className="grid gap-6 lg:grid-cols-2">
          <SkeletonBlock className="h-56 w-full" />
          <SkeletonBlock className="h-56 w-full" />
        </div>
        <span className="sr-only">Loading model evaluation telemetry…</span>
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <ClinicalAlert
          tone="warn"
          role="alert"
          title="Evaluation telemetry unavailable"
          action={
            <button type="button" onClick={() => void loadSummary()} className="secondary-action px-3.5 py-2 text-xs">
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          }
        >
          {error}
        </ClinicalAlert>
      </div>
    );
  }

  const bench = summary.systemBenchmark;
  const tele = summary.runtimeTelemetry;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="eyebrow mb-1.5">Responsible AI &amp; Scientific Evaluation</p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">AI Performance &amp; Reliability Dashboard</h1>
          <p className="mt-1.5 max-w-3xl text-sm muted-copy">
            Displays verified active model provenance, measured CPU pipeline benchmarks, live server abstention telemetry, RAG retrieval benchmarks, and patient-level evaluation computed strictly from supplied labelled CSV data.
          </p>
        </div>
        <button type="button" onClick={() => void loadSummary()} className="secondary-action px-3.5 py-2 text-xs">
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          Refresh
        </button>
      </div>

      {/* Phase 5 Prospective Clinical Validation Boundary */}
      <ClinicalAlert tone="info" title="Phase 5 Human-AI Study Pending — No Synthetic Clinical Claims">
        Prospective clinician-AI diagnostic accuracy, reader-time reduction, and adaptive mode usability trials are deferred to Phase 5 institutional validation. All metrics below reflect either deterministic runtime counts, CPU pipeline benchmarks, curated RAG corpus benchmarks, or user-supplied CSV ground truth.
      </ClinicalAlert>

      {/* Model Provenance & Limitations */}
      <section className="surface-card p-5" aria-labelledby="model-provenance-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cpu className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
            <h2 id="model-provenance-title" className="text-lg font-semibold">Active Model Provenance</h2>
          </div>
          <StatusBadge tone={summary.model.checksum.verified ? 'success' : 'danger'}>
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Checksum {summary.model.checksum.verified ? 'Verified' : 'Unverified'} ({summary.model.checksum.versionTag})
          </StatusBadge>
        </div>

        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3">
            <span className="block text-xs muted-copy">Model ID</span>
            <strong className="font-mono text-xs sm:text-sm">{summary.model.model_id}</strong>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3">
            <span className="block text-xs muted-copy">Input Shape</span>
            <strong className="tabular-nums">{summary.model.input_size.join('×')} × {summary.model.input_channels}ch</strong>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3">
            <span className="block text-xs muted-copy">Preprocessing</span>
            <strong className="font-mono text-xs sm:text-sm">{summary.model.preprocessing_version}</strong>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3">
            <span className="block text-xs muted-copy">Validation Status</span>
            <strong className="capitalize text-[var(--status-warn)]">{summary.model.clinical_validation_status.replaceAll('_', ' ')}</strong>
          </div>
        </div>
        <p className="mt-3 text-xs muted-copy">Architecture: {summary.model.architecture}</p>
        <ul className="mt-2.5 list-disc space-y-1 pl-5 text-xs text-[var(--status-warn)]">
          {summary.model.limitations.map((item) => <li key={item}>{item}</li>)}
        </ul>
      </section>

      {/* Runtime Telemetry, Measured Benchmarks & HITL Governance */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="surface-card p-5" aria-labelledby="runtime-telemetry-title">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
            <h2 id="runtime-telemetry-title" className="text-lg font-semibold">Live Runtime Telemetry</h2>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm tabular-nums">
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3">
              <span className="block text-xs muted-copy">Persisted Analyses</span>
              <strong className="text-lg">{tele.totalAnalyses}</strong>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3">
              <span className="block text-xs muted-copy">Quality Rejections</span>
              <strong className="text-lg">{tele.qualityCounts.failed ?? 0}</strong>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3">
              <span className="block text-xs muted-copy">Abstentions</span>
              <strong className="text-base">{tele.abstentionCount} ({tele.abstentionRate !== null ? `${(tele.abstentionRate * 100).toFixed(1)}%` : 'N/A'})</strong>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3">
              <span className="block text-xs muted-copy">Mean / P95 Latency</span>
              <strong className="text-base">{tele.meanLatencyMs !== null ? `${tele.meanLatencyMs} / ${tele.p95LatencyMs ?? tele.meanLatencyMs} ms` : 'N/A'}</strong>
            </div>
          </div>
        </section>

        <section className="surface-card p-5" aria-labelledby="system-benchmark-title">
          <div className="flex items-center gap-2">
            <Gauge className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
            <h2 id="system-benchmark-title" className="text-lg font-semibold">Measured System Benchmark</h2>
          </div>
          {bench ? (
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm tabular-nums">
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3">
                <span className="block text-xs muted-copy">Warm Inference Mean</span>
                <strong className="text-base">{bench.stageLatenciesMs.warmInferenceMean} ms</strong>
              </div>
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3">
                <span className="block text-xs muted-copy">MC Dropout (12×)</span>
                <strong className="text-base">{bench.stageLatenciesMs.mcDropoutUncertaintyMean} ms</strong>
              </div>
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3">
                <span className="block text-xs muted-copy">Quality Guardian</span>
                <strong className="text-base">{bench.stageLatenciesMs.qualityGuardianMean} ms</strong>
              </div>
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3">
                <span className="block text-xs muted-copy">XAI Bundle Mean</span>
                <strong className="text-base">{bench.stageLatenciesMs.explainabilityBundleMean} ms</strong>
              </div>
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3">
                <span className="block text-xs muted-copy">4-Thread Throughput</span>
                <strong className="text-base">{bench.concurrentInference.totalWallMs} ms</strong>
              </div>
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3">
                <span className="block text-xs muted-copy">Peak Traced Memory</span>
                <strong className="text-base">{bench.pythonTracedPeakMemoryMb.afterPipelineBenchmarks} MB</strong>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-[var(--status-warn)]">No system benchmark artifact found on server (`benchmark_report.json`).</p>
          )}
        </section>

        <section className="surface-card p-5" aria-labelledby="feedback-governance-title">
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
            <h2 id="feedback-governance-title" className="text-lg font-semibold">Clinician Feedback Governance</h2>
          </div>
          {feedbackSummary ? (
            <div className="mt-4 space-y-3 text-sm">
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3">
                <span className="block text-xs muted-copy">Curated Feedback Records</span>
                <strong className="text-lg tabular-nums">{feedbackSummary.count}</strong>
              </div>
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3">
                <span className="block text-xs muted-copy">Autonomous Model Retraining</span>
                <StatusBadge tone={feedbackSummary.autoRetrainingEnabled ? 'warn' : 'success'} className="mt-1">
                  {feedbackSummary.autoRetrainingEnabled ? 'Enabled' : 'Disabled (Human-Gated)'}
                </StatusBadge>
              </div>
              <p className="text-xs muted-copy">
                Clinician disagreement &amp; correction records are preserved separately from original model predictions for governance review.
              </p>
            </div>
          ) : (
            <p className="mt-4 text-xs muted-copy">
              Feedback dataset telemetry loads when clinician governance records are available on the server.
            </p>
          )}
        </section>
      </div>

      {/* RAG Hybrid Retrieval & Groundedness Benchmark */}
      <section className="surface-card p-5" aria-labelledby="rag-eval-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookCheck className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
            <h2 id="rag-eval-title" className="text-lg font-semibold">RAG Retrieval &amp; Groundedness Benchmark</h2>
          </div>
          {ragSummary && (
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="info" className="tabular-nums">
                {ragSummary.benchmarkSize} Queries · Top-{ragSummary.topK}
              </StatusBadge>
              <StatusBadge tone="success">
                Recommended: {ragSummary.recommendedMode}
              </StatusBadge>
            </div>
          )}
        </div>

        {ragSummary ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border)] muted-copy">
                  <th className="py-2 pr-3 font-semibold">Strategy Mode</th>
                  <th className="py-2 px-3 font-semibold">Precision@K</th>
                  <th className="py-2 px-3 font-semibold">Recall@K</th>
                  <th className="py-2 px-3 font-semibold">MRR</th>
                  <th className="py-2 px-3 font-semibold">NDCG</th>
                  <th className="py-2 px-3 font-semibold">Citation Correctness</th>
                  <th className="py-2 px-3 font-semibold">Unsupported Claim Rate</th>
                  <th className="py-2 pl-3 font-semibold">Mean Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {ragSummary.strategies.map((row) => (
                  <tr key={row.mode}>
                    <td className="py-2.5 pr-3 font-semibold capitalize">{row.mode.replaceAll('_', ' ')}</td>
                    <td className="py-2.5 px-3">{row.precisionAtK.toFixed(3)}</td>
                    <td className="py-2.5 px-3">{row.recallAtK.toFixed(3)}</td>
                    <td className="py-2.5 px-3">{row.mrr.toFixed(3)}</td>
                    <td className="py-2.5 px-3">{row.ndcg.toFixed(3)}</td>
                    <td className="py-2.5 px-3">{(row.citationCorrectness * 100).toFixed(1)}%</td>
                    <td className="py-2.5 px-3">{(row.unsupportedClaimRate * 100).toFixed(1)}%</td>
                    <td className="py-2.5 pl-3">
                      {row.meanEndToEndLatencyMs != null ? `${row.meanEndToEndLatencyMs.toFixed(1)} ms` : 'N/A'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 text-xs muted-copy">
            Live RAG benchmark breakdown is shown when `/api/knowledge/evaluate` responds with curated query metrics.
          </p>
        )}
      </section>

      {/* Clinical Evaluation & CSV Upload */}
      <section className="surface-card p-5" aria-labelledby="clinical-eval-title">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
              <h2 id="clinical-eval-title" className="text-lg font-semibold">Patient-Level Scientific Evaluation</h2>
            </div>
            <p className="mt-1 text-sm muted-copy">
              {summary.clinicalEvaluation.reason}
            </p>
          </div>
          <label className="primary-action cursor-pointer px-4 py-2 text-xs">
            <span>{evalLoading ? 'Evaluating…' : 'Upload Labelled CSV'}</span>
            <input type="file" accept=".csv" onChange={(e) => void handleCsvUpload(e)} className="sr-only" disabled={evalLoading} />
          </label>
        </div>

        {evalError && (
          <div className="mt-4">
            <ClinicalAlert tone="danger" role="alert" title="CSV evaluation failed">
              {evalError}
            </ClinicalAlert>
          </div>
        )}

        {!evalResult ? (
          <div className="mt-5 flex items-start gap-3 rounded-xl border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 p-4 text-sm">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-warn)]" aria-hidden="true" />
            <div>
              <strong>Clinical performance metrics unavailable.</strong> Supply a CSV with columns <code>patient_id</code>, <code>label</code> (0/1), and <code>score</code> (0..1) to compute AUROC, AUPRC, Brier score, ECE, confusion matrix, ROC/PR curves, and risk-coverage curves. No synthetic metrics are displayed.
            </div>
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <StatusBadge tone="success">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Measured on {evalResult.sampleSize} rows ({evalResult.patientCount} patients)
              </StatusBadge>
              <StatusBadge tone={evalResult.patientLevelLeakageDetected ? 'danger' : 'neutral'}>
                Patient-level leakage: {evalResult.patientLevelLeakageDetected ? 'DETECTED' : 'None (0 shared patients)'}
              </StatusBadge>
            </div>

            <div className="grid gap-3 text-sm tabular-nums sm:grid-cols-3 lg:grid-cols-6">
              {[
                ['AUROC', evalResult.metrics.auroc],
                ['AUPRC', evalResult.metrics.auprc],
                ['Accuracy', evalResult.metrics.accuracy],
                ['Sensitivity', evalResult.metrics.sensitivity],
                ['Specificity', evalResult.metrics.specificity ?? 'N/A'],
                ['F1 Score', evalResult.metrics.f1],
                ['Precision', evalResult.metrics.precision],
                ['Brier Score', evalResult.metrics.brierScore],
                ['ECE', evalResult.metrics.expectedCalibrationError],
                ['FPR', evalResult.metrics.falsePositiveRate ?? 'N/A'],
                ['FNR', evalResult.metrics.falseNegativeRate ?? 'N/A'],
              ].map(([label, val]) => (
                <div key={String(label)} className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3">
                  <span className="block text-xs muted-copy">{label}</span>
                  <strong className="text-base">{String(val)}</strong>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/20 p-4 text-sm tabular-nums">
              <h3 className="font-semibold">Confusion Matrix (Threshold 0.50)</h3>
              <div className="mt-3 grid max-w-md grid-cols-2 gap-2 text-center">
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">TN: <strong>{evalResult.confusionMatrix.tn}</strong></div>
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">FP: <strong>{evalResult.confusionMatrix.fp}</strong></div>
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">FN: <strong>{evalResult.confusionMatrix.fn}</strong></div>
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">TP: <strong>{evalResult.confusionMatrix.tp}</strong></div>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/20 p-4">
                <h3 className="mb-3 text-sm font-semibold">ROC Curve</h3>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={evalResult.curves.roc}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#475569" />
                      <XAxis dataKey="x" type="number" domain={[0, 1]} stroke="#94a3b8" />
                      <YAxis dataKey="y" type="number" domain={[0, 1]} stroke="#94a3b8" />
                      <Tooltip />
                      <Line type="monotone" dataKey="y" name="TPR" stroke="#38bdf8" dot={false} strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/20 p-4">
                <h3 className="mb-3 text-sm font-semibold">Risk–Coverage Curve</h3>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={evalResult.curves.riskCoverage.filter((p) => p.selectiveRisk !== null)}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#475569" />
                      <XAxis dataKey="coverage" type="number" domain={[0, 1]} stroke="#94a3b8" />
                      <YAxis dataKey="selectiveRisk" type="number" domain={[0, 1]} stroke="#94a3b8" />
                      <Tooltip />
                      <Line type="monotone" dataKey="selectiveRisk" name="Selective Risk" stroke="#f59e0b" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export default function EvaluationPage() {
  return (
    <ProtectedRoute>
      <EvaluationDashboardContent />
    </ProtectedRoute>
  );
}
