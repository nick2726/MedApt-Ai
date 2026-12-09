"""System Performance Benchmarking & Configurable Infrastructure Cost Analysis (Phase 5)."""

from __future__ import annotations

import json
import os
import platform
import statistics
import sys
import time
import tracemalloc
from typing import Any

from django.conf import settings

from imaging_service.adaptive_policy import ContextPolicyEngine
from imaging_service.guardrails import validate_output_guardrails
from imaging_service.models import Analysis
from knowledge_service.models import KnowledgeDocument
from knowledge_service.rag_pipeline import retrieve_evidence
from knowledge_service.seed_corpus import seed_default_corpus


def _percentile(sorted_vals: list[float], pct: float) -> float | None:
    if not sorted_vals:
        return None
    idx = min(len(sorted_vals) - 1, max(0, int(round((pct / 100.0) * (len(sorted_vals) - 1)))))
    return round(sorted_vals[idx], 3)


def _latency_stats(vals: list[float]) -> dict[str, Any]:
    if not vals:
        return {'count': 0, 'meanMs': None, 'medianMs': None, 'p95Ms': None, 'p99Ms': None}
    s = sorted(vals)
    return {
        'count': len(s),
        'meanMs': round(sum(s) / len(s), 3),
        'medianMs': round(statistics.median(s), 3),
        'p95Ms': _percentile(s, 95),
        'p99Ms': _percentile(s, 99),
    }


def estimate_cost_and_scalability(
    *,
    llm_cost_per_1k_input_tokens_usd: float = 0.00015,
    llm_cost_per_1k_output_tokens_usd: float = 0.0006,
    avg_copilot_input_tokens: int = 850,
    avg_copilot_output_tokens: int = 250,
    copilot_turns_per_analysis: float = 2.0,
    embedding_cost_per_1k_tokens_usd: float = 0.0,  # Local deterministic embeddings by default
    storage_mb_per_analysis_metadata: float = 0.08,
    compute_cost_per_cpu_hour_usd: float = 0.045,
    measured_pipeline_seconds_per_analysis: float = 2.83,
) -> dict[str, Any]:
    """Separate measured telemetry from configurable infrastructure cost projections."""
    compute_per_analysis = (measured_pipeline_seconds_per_analysis / 3600.0) * compute_cost_per_cpu_hour_usd
    llm_per_turn = (
        (avg_copilot_input_tokens / 1000.0) * llm_cost_per_1k_input_tokens_usd
        + (avg_copilot_output_tokens / 1000.0) * llm_cost_per_1k_output_tokens_usd
    )
    llm_per_analysis_if_external = llm_per_turn * copilot_turns_per_analysis
    total_per_analysis_deterministic_local = compute_per_analysis
    total_per_analysis_with_external_llm = compute_per_analysis + llm_per_analysis_if_external

    workloads = []
    for daily_cases in (100, 1000, 10000):
        total_cpu_hours = round((daily_cases * measured_pipeline_seconds_per_analysis) / 3600.0, 2)
        workloads.append({
            'dailyAnalyses': daily_cases,
            'monthlyAnalyses': daily_cases * 30,
            'estimatedCpuHoursPerDay': total_cpu_hours,
            'estimatedStorageMbPerDay': round(daily_cases * storage_mb_per_analysis_metadata, 2),
            'projectedDailyCostLocalFallbackUsd': round(daily_cases * total_per_analysis_deterministic_local, 4),
            'projectedDailyCostWithExternalLlmUsd': round(daily_cases * total_per_analysis_with_external_llm, 4),
            'loadTested': False,
            'status': 'simulated_projection_not_load_tested',
        })

    return {
        'assumptions': {
            'llmCostPer1kInputTokensUsd': llm_cost_per_1k_input_tokens_usd,
            'llmCostPer1kOutputTokensUsd': llm_cost_per_1k_output_tokens_usd,
            'avgCopilotInputTokens': avg_copilot_input_tokens,
            'avgCopilotOutputTokens': avg_copilot_output_tokens,
            'copilotTurnsPerAnalysis': copilot_turns_per_analysis,
            'embeddingCostPer1kTokensUsd': embedding_cost_per_1k_tokens_usd,
            'storageMbPerAnalysisMetadata': storage_mb_per_analysis_metadata,
            'computeCostPerCpuHourUsd': compute_cost_per_cpu_hour_usd,
            'measuredPipelineSecondsPerAnalysis': measured_pipeline_seconds_per_analysis,
        },
        'unitEstimates': {
            'estimatedCostPerResearchAnalysisLocalUsd': round(total_per_analysis_deterministic_local, 6),
            'estimatedCostPerResearchAnalysisExternalLlmUsd': round(total_per_analysis_with_external_llm, 6),
            'estimatedCostPerCopilotInteractionExternalUsd': round(llm_per_turn, 6),
            'estimatedLocalEmbeddingCostUsd': 0.0,
        },
        'projectedWorkloads': workloads,
        'disclosure': 'Projections only. High-volume workloads (1,000-10,000/day) have NOT been load-tested.',
    }


def run_system_performance_benchmark(*, iterations: int = 20) -> dict[str, Any]:
    """Measure live DB, RAG retrieval, adaptive policy, guardrail latencies, and memory/env."""
    if KnowledgeDocument.objects.count() == 0:
        seed_default_corpus()

    tracemalloc.start()
    db_latencies: list[float] = []
    bm25_latencies: list[float] = []
    vector_latencies: list[float] = []
    rerank_latencies: list[float] = []
    policy_latencies: list[float] = []
    guardrail_latencies: list[float] = []
    e2e_rag_latencies: list[float] = []
    errors = 0

    engine = ContextPolicyEngine()
    sample_model = {'status': 'complete', 'rawScore': 0.74, 'uncertainty': {'uncertaintyLevel': 'low', 'predictiveEntropy': 0.21, 'decisionBoundaryMargin': 0.24}, 'abstention': {'abstained': False}}

    t_wall0 = time.perf_counter()
    for _ in range(iterations):
        try:
            t0 = time.perf_counter()
            _ = list(Analysis.objects.all()[:20].values('id', 'status'))
            _ = KnowledgeDocument.objects.filter(is_active=True).count()
            db_latencies.append((time.perf_counter() - t0) * 1000)

            t1 = time.perf_counter()
            ret = retrieve_evidence('consolidation atelectasis chest radiograph', top_k=3, mode='hybrid_rerank')
            e2e_rag_latencies.append((time.perf_counter() - t1) * 1000)
            timings = ret.get('timingsMs') or {}
            bm25_latencies.append(float(timings.get('bm25Ms', 0.0)))
            vector_latencies.append(float(timings.get('vectorMs', 0.0)))
            rerank_latencies.append(float(timings.get('rerankMs', 0.0)))

            t2 = time.perf_counter()
            engine.evaluate(
                assistance_mode='detailed_review',
                model_output=sample_model,
                quality_result={'status': 'passed'},
                uncertainty=sample_model.get('uncertainty'),
                abstention=sample_model.get('abstention'),
                analysis_status='complete',
            )
            policy_latencies.append((time.perf_counter() - t2) * 1000)

            t3 = time.perf_counter()
            validate_output_guardrails(
                {
                    'provider': 'deterministic_grounded_fallback',
                    'llmStatus': 'fallback_unavailable',
                    'assistanceMode': 'detailed_review',
                    'modelFindings': 'Positive signal.',
                    'contextAwareExplanation': 'Evidence summary.',
                    'uncertaintyInformation': 'Uncertainty level: low.',
                    'supportingEvidenceIds': [],
                },
                verified_citations=[],
                abstention={'abstained': False},
                uncertainty={'uncertaintyLevel': 'low'},
            )
            guardrail_latencies.append((time.perf_counter() - t3) * 1000)
        except Exception:
            errors += 1

    wall_s = max(0.001, time.perf_counter() - t_wall0)
    current_mem, peak_mem = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    existing_p2_bench = None
    p2_path = os.path.join(settings.BASE_DIR, 'benchmark_report.json')
    if os.path.isfile(p2_path):
        try:
            with open(p2_path, 'r', encoding='utf-8') as f:
                existing_p2_bench = json.load(f)
        except (OSError, ValueError):
            existing_p2_bench = None

    p2_e2e_s = (
        float(existing_p2_bench.get('stageLatenciesMs', {}).get('endToEndMean', 2828.38)) / 1000.0
        if existing_p2_bench
        else 2.83
    )

    return {
        'status': 'measured',
        'iterations': iterations,
        'errorRate': round(errors / max(1, iterations), 4),
        'throughputOpsPerSec': round(iterations / wall_s, 2),
        'environment': {
            'pythonVersion': sys.version.split()[0],
            'platform': platform.platform(),
            'cpuCount': os.cpu_count(),
            'gpuAvailable': False,
        },
        'memoryMb': {
            'tracedCurrentMb': round(current_mem / (1024 * 1024), 3),
            'tracedPeakMb': round(peak_mem / (1024 * 1024), 3),
        },
        'stageLatencies': {
            'databaseQuery': _latency_stats(db_latencies),
            'bm25Retrieval': _latency_stats(bm25_latencies),
            'vectorRetrieval': _latency_stats(vector_latencies),
            'reranking': _latency_stats(rerank_latencies),
            'ragEndToEnd': _latency_stats(e2e_rag_latencies),
            'adaptivePolicy': _latency_stats(policy_latencies),
            'guardrailCheck': _latency_stats(guardrail_latencies),
        },
        'imagingPipelineBenchmarkReference': existing_p2_bench,
        'costAndScalability': estimate_cost_and_scalability(measured_pipeline_seconds_per_analysis=p2_e2e_s),
    }
