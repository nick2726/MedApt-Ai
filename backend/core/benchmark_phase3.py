"""Phase 3 Benchmarking Script: Ingestion, Embedding, RAG Comparison, Explanations & Guardrails."""

from __future__ import annotations

import json
import os
import sys
import time
from datetime import datetime, timezone

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')

import django

django.setup()

from imaging_service.adaptive_policy import ContextPolicyEngine  # noqa: E402
from imaging_service.guardrails import (  # noqa: E402
    validate_input_guardrails,
    validate_output_guardrails,
    validate_retrieval_guardrails,
)
from knowledge_service.embedder import ensure_chunk_embeddings  # noqa: E402
from knowledge_service.explanation_engine import generate_structured_explanation  # noqa: E402
from knowledge_service.ingestion import ingest_document  # noqa: E402
from knowledge_service.models import DocumentChunk, KnowledgeDocument  # noqa: E402
from knowledge_service.rag_evaluation import run_rag_evaluation_comparison  # noqa: E402
from knowledge_service.rag_pipeline import retrieve_evidence  # noqa: E402
from knowledge_service.seed_corpus import seed_default_corpus  # noqa: E402


def main() -> None:
    t0 = time.perf_counter()
    seed_stats = seed_default_corpus()
    seed_ms = round((time.perf_counter() - t0) * 1000, 2)

    # Benchmark ingestion of a fresh transient versioned document in isolated benchmark check
    bench_title = 'Phase 3 Latency Benchmark Document'
    KnowledgeDocument.objects.filter(title=bench_title).delete()
    t_ing = time.perf_counter()
    ing_res = ingest_document(
        title=bench_title,
        content='## Opacity Review\nFocal lung consolidation on frontal radiographs correlates with vital signs and hypoxia.',
        raw_format='markdown',
        source_name='WHO Respiratory Publications',
        publishing_organization='World Health Organization (WHO)',
        source_url='https://www.who.int/health-topics/pneumonia',
    )
    ingest_ms = round((time.perf_counter() - t_ing) * 1000, 2)

    chunks = list(DocumentChunk.objects.all())
    t_emb = time.perf_counter()
    emb_res = ensure_chunk_embeddings(chunks)
    emb_cache_hit_ms = round((time.perf_counter() - t_emb) * 1000, 2)

    # Remove transient benchmark doc so production DB keeps clean seeded corpus
    KnowledgeDocument.objects.filter(title=bench_title).delete()

    # Retrieval stage micro-benchmarks
    q = 'consolidation atelectasis differential and Grad-CAM uncertainty limitations'
    mode_timings = {}
    sample_ret = None
    for mode in ('bm25', 'vector', 'hybrid', 'hybrid_rerank'):
        res = retrieve_evidence(q, top_k=3, mode=mode)
        mode_timings[mode] = res['timingsMs']
        if mode == 'hybrid_rerank':
            sample_ret = res

    # Input/Retrieval/Output Guardrail & Structured Explanation benchmark
    t_in = time.perf_counter()
    in_check = validate_input_guardrails(q)
    in_ms = round((time.perf_counter() - t_in) * 1000, 2)

    t_retg = time.perf_counter()
    ret_check = validate_retrieval_guardrails(sample_ret or {'status': 'insufficient_evidence', 'citations': []})
    retg_ms = round((time.perf_counter() - t_retg) * 1000, 2)

    policy = ContextPolicyEngine.evaluate(
        assistance_mode='detailed_review',
        quality_result={'status': 'passed', 'reasons': []},
        model_output={'rawScore': 0.78, 'modelVersion': 'sha256:4008b9e8d1ab21c5'},
        uncertainty={'uncertaintyLevel': 'low', 'predictiveEntropy': 0.25, 'decisionBoundaryMargin': 0.28},
        abstention={'abstained': False, 'policyState': 'analysis_available'},
        evidence=sample_ret,
    )
    t_exp = time.perf_counter()
    exp = generate_structured_explanation(
        policy_output=policy,
        quality_result={'status': 'passed', 'reasons': []},
        model_output={'rawScore': 0.78, 'modelVersion': 'sha256:4008b9e8d1ab21c5'},
        uncertainty={'uncertaintyLevel': 'low', 'predictiveEntropy': 0.25, 'decisionBoundaryMargin': 0.28},
        abstention={'abstained': False, 'policyState': 'analysis_available'},
        evidence_bundle=sample_ret,
        question=q,
    )
    exp_ms = round((time.perf_counter() - t_exp) * 1000, 2)

    t_outg = time.perf_counter()
    out_check = validate_output_guardrails(
        exp,
        verified_citations=ret_check['verifiedCitations'],
        abstention={'abstained': False},
        uncertainty={'uncertaintyLevel': 'low'},
    )
    outg_ms = round((time.perf_counter() - t_outg) * 1000, 2)

    rag_eval = run_rag_evaluation_comparison(top_k=3)

    report = {
        'generatedAt': datetime.now(timezone.utc).isoformat(),
        'corpus': {
            'seedStats': seed_stats,
            'seedDurationMs': seed_ms,
            'activeDocuments': KnowledgeDocument.objects.filter(is_active=True, is_deprecated=False).count(),
            'activeChunks': DocumentChunk.objects.count(),
        },
        'stageLatenciesMs': {
            'singleDocumentIngestAndEmbedMs': ingest_ms,
            'embeddingCacheCheckMs': emb_cache_hit_ms,
            'embeddingCacheResult': emb_res,
            'retrievalModes': mode_timings,
            'inputGuardrailMs': in_ms,
            'retrievalGuardrailMs': retg_ms,
            'structuredExplanationMs': exp_ms,
            'outputGuardrailMs': outg_ms,
            'endToEndRagExplainGuardrailMs': round(
                in_ms + mode_timings['hybrid_rerank']['totalMs'] + retg_ms + exp_ms + outg_ms, 2
            ),
        },
        'guardrailSampleStatus': out_check['state'],
        'ragEvaluation': rag_eval,
    }

    out_path = os.path.join(os.path.dirname(__file__), 'phase3_benchmark_report.json')
    with open(out_path, 'w', encoding='utf-8') as handle:
        json.dump(report, handle, indent=2)
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
