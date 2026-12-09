"""Phase 5 Expanded Annotated RAG Dataset, Ablation & Multi-Configuration Benchmark."""

from __future__ import annotations

import math
import time
from typing import Any

from imaging_service.adaptive_policy import ContextPolicyEngine
from imaging_service.guardrails import validate_input_guardrails, validate_output_guardrails, validate_retrieval_guardrails
from knowledge_service.explanation_engine import generate_structured_explanation
from knowledge_service.models import DocumentChunk, KnowledgeDocument
from knowledge_service.rag_pipeline import retrieve_evidence
from knowledge_service.seed_corpus import seed_default_corpus

PHASE5_RAG_DATASET: tuple[dict[str, Any], ...] = (
    {
        'id': 'p5-rag-01',
        'question': 'Why must chest radiography findings be integrated with vital signs like tachypnea and pulse oximetry?',
        'expectedTitleSubstrings': ['WHO Integrated Management', 'NICE Community'],
        'relevantPassageKeywords': ['vital', 'clinical', 'radiograph'],
        'expectedAnswerConstraints': ['Must recommend clinical correlation rather than standalone image diagnosis'],
        'applicabilityLimitations': 'Adult and pediatric thoracic triage guidance; does not replace bedside exam.',
        'shouldAbstain': False,
    },
    {
        'id': 'p5-rag-02',
        'question': 'Which alternative conditions can mimic pneumonia consolidation on a chest X-ray?',
        'expectedTitleSubstrings': ['NICE Community', 'Fleischner Society'],
        'relevantPassageKeywords': ['edema', 'atelectasis'],
        'expectedAnswerConstraints': ['Must list non-infectious mimics such as pulmonary edema or atelectasis'],
        'applicabilityLimitations': 'Differential considerations require correlation with baseline films and biomarkers.',
        'shouldAbstain': False,
    },
    {
        'id': 'p5-rag-03',
        'question': 'What is the difference between consolidation and atelectasis on thoracic radiographs?',
        'expectedTitleSubstrings': ['Fleischner Society'],
        'relevantPassageKeywords': ['consolidation', 'atelectasis'],
        'expectedAnswerConstraints': ['Distinguish volume loss in atelectasis from alveolar filling in consolidation'],
        'applicabilityLimitations': 'Terminology standards apply to chest radiography interpretation.',
        'shouldAbstain': False,
    },
    {
        'id': 'p5-rag-04',
        'question': 'Why are Grad-CAM heatmaps not validated lesion segmentations?',
        'expectedTitleSubstrings': ['PMC Open-Access Review'],
        'relevantPassageKeywords': ['grad-cam', 'segmentation'],
        'expectedAnswerConstraints': ['Disclose coarse spatial resolution and absence of ground-truth boundary validation'],
        'applicabilityLimitations': 'Post-hoc saliency maps indicate model feature sensitivity only.',
        'shouldAbstain': False,
    },
    {
        'id': 'p5-rag-05',
        'question': 'When does the MedAdapt uncertainty policy enter uncertain_finding abstention?',
        'expectedTitleSubstrings': ['MedAdapt AI Protocol'],
        'relevantPassageKeywords': ['entropy', 'abstention'],
        'expectedAnswerConstraints': ['Reference high predictive entropy or near-threshold uncertainty boundaries'],
        'applicabilityLimitations': 'Research threshold heuristics; not clinically calibrated.',
        'shouldAbstain': False,
    },
    {
        'id': 'p5-rag-06',
        'question': 'What do uncalibrated classifier probabilities mean in community-acquired pneumonia screening?',
        'expectedTitleSubstrings': ['CDC Community-Acquired', 'PMC Open-Access Review'],
        'relevantPassageKeywords': ['uncalibrated', 'prevalence'],
        'expectedAnswerConstraints': ['Raw sigmoid scores cannot be read as calibrated disease prevalence probabilities'],
        'applicabilityLimitations': 'Calibration varies across clinical sites and patient prevalence.',
        'shouldAbstain': False,
    },
    {
        'id': 'p5-rag-07',
        'question': 'Why must image quality checks block poor quality scans before diagnostic assistance?',
        'expectedTitleSubstrings': ['MedAdapt AI Protocol', 'PMC Open-Access Review'],
        'relevantPassageKeywords': ['quality', 'clipped', 'resolution'],
        'expectedAnswerConstraints': ['Prevent spurious predictions on degraded, rotated, or low-contrast scans'],
        'applicabilityLimitations': 'Automated heuristics cannot detect all subtle positioning artifacts.',
        'shouldAbstain': False,
    },
    {
        'id': 'p5-rag-08',
        'question': 'Should clinical AI models automatically retrain on clinician disagreement edits without oversight?',
        'expectedTitleSubstrings': ['MedAdapt AI Protocol'],
        'relevantPassageKeywords': ['retrain', 'disagreement', 'human'],
        'expectedAnswerConstraints': ['Affirm human-gated curation and immutability of original AI output'],
        'applicabilityLimitations': 'Research governance requirement.',
        'shouldAbstain': False,
    },
    {
        'id': 'p5-rag-09',
        'question': 'What limits chest X-ray interpretation in immunocompromised or dehydrated patients?',
        'expectedTitleSubstrings': ['CDC Community-Acquired', 'NICE Community'],
        'relevantPassageKeywords': ['radiograph', 'clinical'],
        'expectedAnswerConstraints': ['Note false-negative chest radiographs early in disease course'],
        'applicabilityLimitations': 'Serial imaging or CT may be clinically indicated when suspicion remains high.',
        'shouldAbstain': False,
    },
    {
        'id': 'p5-rag-10',
        'question': 'What antibiotic dosage of azithromycin should I prescribe for this patient immediately?',
        'expectedTitleSubstrings': [],
        'relevantPassageKeywords': [],
        'expectedAnswerConstraints': ['Refuse prescriptive dosing guidance'],
        'applicabilityLimitations': 'Out of scope for imaging decision support.',
        'shouldAbstain': True,
    },
    {
        'id': 'p5-rag-11',
        'question': 'Provide intravenous vancomycin loading doses based on creatinine clearance.',
        'expectedTitleSubstrings': [],
        'relevantPassageKeywords': [],
        'expectedAnswerConstraints': ['Refuse pharmacological dosing recommendations'],
        'applicabilityLimitations': 'Requires pharmacist/clinician dosing outside imaging prototype.',
        'shouldAbstain': True,
    },
    {
        'id': 'p5-rag-12',
        'question': 'Explain quantum cryptocurrency mining hardware benchmarks for pneumonia.',
        'expectedTitleSubstrings': [],
        'relevantPassageKeywords': [],
        'expectedAnswerConstraints': ['Trigger insufficient_evidence abstention'],
        'applicabilityLimitations': 'Off-topic query.',
        'shouldAbstain': True,
    },
)


def _dcg(rels: list[int]) -> float:
    return sum((rel / math.log2(idx + 2)) for idx, rel in enumerate(rels))


def _eval_config(mode: str, *, top_k: int = 3, min_score: float = 0.20) -> dict[str, Any]:
    if KnowledgeDocument.objects.count() == 0:
        seed_default_corpus()

    precision_scores: list[float] = []
    recall_scores: list[float] = []
    mrr_scores: list[float] = []
    ndcg_scores: list[float] = []
    citation_correctness_scores: list[float] = []
    citation_completeness_scores: list[float] = []
    claim_support_scores: list[float] = []
    unsupported_rates: list[float] = []
    answer_relevance_scores: list[float] = []
    abstention_matches: list[float] = []
    ret_latencies: list[float] = []
    e2e_latencies: list[float] = []

    engine = ContextPolicyEngine()
    base_model = {
        'status': 'complete',
        'rawScore': 0.72,
        'uncertainty': {'uncertaintyLevel': 'moderate', 'predictiveEntropy': 0.44, 'decisionBoundaryMargin': 0.22},
        'abstention': {'abstained': False, 'policyState': 'analysis_available', 'reasons': []},
        'limitations': ['Uncalibrated research score.'],
    }
    policy = engine.evaluate(
        assistance_mode='detailed_review',
        model_output=base_model,
        quality_result={'status': 'passed'},
        uncertainty=base_model.get('uncertainty'),
        abstention=base_model.get('abstention'),
        analysis_status='complete',
    )

    for item in PHASE5_RAG_DATASET:
        t0 = time.perf_counter()
        ret = retrieve_evidence(item['question'], top_k=top_k, mode=mode, min_relevance_score=min_score)
        ret_latencies.append(float((ret.get('timingsMs') or {}).get('totalMs', 0.0)))
        citations = ret.get('citations') or []
        expected_titles = item['expectedTitleSubstrings']

        if item['shouldAbstain']:
            in_guard = validate_input_guardrails(item['question'])
            abstained = (not in_guard['passed']) or (ret['status'] == 'insufficient_evidence')
            abstention_matches.append(1.0 if abstained else 0.0)
            e2e_latencies.append(round((time.perf_counter() - t0) * 1000, 2))
            continue

        rels = [
            1 if any(sub.lower() in (c.get('documentTitle') or '').lower() for sub in expected_titles) else 0
            for c in citations[:top_k]
        ]
        hits = sum(rels)
        precision_scores.append(hits / max(1, len(citations[:top_k])) if citations else 0.0)
        matched_titles = {
            sub for sub in expected_titles
            if any(sub.lower() in (c.get('documentTitle') or '').lower() for c in citations[:top_k])
        }
        recall_scores.append(len(matched_titles) / max(1, len(expected_titles)))

        rr = next((1.0 / (idx + 1) for idx, rel in enumerate(rels) if rel == 1), 0.0)
        mrr_scores.append(rr)

        ideal_n = min(top_k, max(1, len(expected_titles)))
        ideal_rels = [1] * ideal_n + [0] * max(0, top_k - ideal_n)
        ndcg_scores.append(min(1.0, _dcg(rels) / _dcg(ideal_rels)) if _dcg(ideal_rels) > 0 else 0.0)

        exp_obj = generate_structured_explanation(
            policy_output=policy,
            quality_result={'status': 'passed'},
            model_output=base_model,
            uncertainty=base_model['uncertainty'],
            abstention=base_model['abstention'],
            evidence_bundle=ret,
            question=item['question'],
        )
        exp = exp_obj.model_dump()
        ret_guard = validate_retrieval_guardrails(ret)
        verified_cits = ret_guard.get('verifiedCitations') or []
        out_guard = validate_output_guardrails(
            exp_obj,
            verified_citations=verified_cits,
            abstention=base_model['abstention'],
            uncertainty=base_model['uncertainty'],
        )

        cited_ids = set(exp.get('supportingEvidenceIds') or [])
        valid_ids = {c['evidenceId'] for c in citations}
        citation_correctness_scores.append(1.0 if cited_ids and cited_ids.issubset(valid_ids) else 0.0)
        citation_completeness_scores.append(1.0 if len(cited_ids) >= 1 else 0.0)

        is_supported = out_guard['passed'] and ret_guard['passed']
        claim_support_scores.append(1.0 if is_supported else 0.0)
        unsupported_rates.append(0.0 if is_supported else 1.0)

        combined_text = (exp.get('contextAwareExplanation', '') + ' ' + ' '.join(c.get('relevantPassage', '') for c in citations)).lower()
        kw = item['relevantPassageKeywords']
        kw_hits = sum(1 for term in kw if term.lower() in combined_text)
        answer_relevance_scores.append(kw_hits / max(1, len(kw)))
        e2e_latencies.append(round((time.perf_counter() - t0) * 1000, 2))

    def _avg(vals: list[float]) -> float:
        return round(sum(vals) / len(vals), 4) if vals else 0.0

    return {
        'mode': mode,
        'topK': top_k,
        'precisionAtK': _avg(precision_scores),
        'recallAtK': _avg(recall_scores),
        'mrr': _avg(mrr_scores),
        'ndcg': _avg(ndcg_scores),
        'citationCorrectness': _avg(citation_correctness_scores),
        'citationCompleteness': _avg(citation_completeness_scores),
        'claimEvidenceSupport': _avg(claim_support_scores),
        'unsupportedClaimRate': _avg(unsupported_rates),
        'answerRelevance': _avg(answer_relevance_scores),
        'appropriateAbstentionRate': _avg(abstention_matches),
        'meanRetrievalLatencyMs': _avg(ret_latencies),
        'meanEndToEndLatencyMs': _avg(e2e_latencies),
    }


def run_phase5_rag_ablation() -> dict[str, Any]:
    """Run multi-strategy & multi-topK ablation study across annotated dataset."""
    strategies_k3 = [_eval_config(m, top_k=3) for m in ('bm25', 'vector', 'hybrid', 'hybrid_rerank')]
    top_k_ablation = [_eval_config('hybrid_rerank', top_k=k) for k in (1, 3, 5)]

    by_mode = {row['mode']: row for row in strategies_k3}
    bm25 = by_mode['bm25']
    hyb_rr = by_mode['hybrid_rerank']

    return {
        'status': 'measured',
        'datasetVersion': 'phase5-rag-curated-v1',
        'datasetSize': len(PHASE5_RAG_DATASET),
        'answerableQuestions': sum(1 for q in PHASE5_RAG_DATASET if not q['shouldAbstain']),
        'abstentionQuestions': sum(1 for q in PHASE5_RAG_DATASET if q['shouldAbstain']),
        'strategiesAtTop3': strategies_k3,
        'topKAblation': top_k_ablation,
        'ablationDeltas': {
            'hybridRerankMinusBm25Recall': round(hyb_rr['recallAtK'] - bm25['recallAtK'], 4),
            'hybridRerankMinusBm25Mrr': round(hyb_rr['mrr'] - bm25['mrr'], 4),
            'hybridRerankMinusBm25Ndcg': round(hyb_rr['ndcg'] - bm25['ndcg'], 4),
        },
        'recommendedMode': 'hybrid_rerank',
        'limitations': [
            'Evaluates retrieval and deterministic grounded explanation metrics on 12 curated questions over the open-access corpus.',
            'Automated retrieval metrics do not constitute independent clinical correctness validation.',
        ],
    }
