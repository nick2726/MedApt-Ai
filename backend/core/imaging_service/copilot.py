"""Bounded 6-Component Case Orchestration and Evidence-Grounded Copilot (Phase 3)."""

from __future__ import annotations

import time
from typing import Any

from django.db import transaction

from knowledge_service.explanation_engine import (
    EXPLANATION_ENGINE_VERSION,
    GroundedFallbackExplanationAdapter,
    StructuredExplanation,
    generate_structured_explanation,
)
from knowledge_service.models import KnowledgeDocument
from knowledge_service.rag_pipeline import build_clinical_query, retrieve_evidence
from knowledge_service.seed_corpus import seed_default_corpus

from .adaptive_policy import CONTEXT_POLICY_VERSION, ContextPolicyEngine
from .guardrails import (
    validate_input_guardrails,
    validate_output_guardrails,
    validate_retrieval_guardrails,
)
from .models import Analysis, AnalysisEvent, CaseCopilotTurn


def _ensure_corpus_ready() -> None:
    if KnowledgeDocument.objects.count() == 0:
        seed_default_corpus()


def _summarize_conversation(turns: list[CaseCopilotTurn]) -> str:
    if not turns:
        return ''
    recent = turns[-4:]
    snippets = [f'T{t.turn_index}: {t.question[:80]} -> {t.guardrail_state}' for t in recent]
    return ' | '.join(snippets)


def _suggested_followups(mode: str, abstained: bool, evidence_status: str) -> list[str]:
    followups = [
        'What are the limitations of the 150x150 CNN model on this radiograph?',
        'What does the Grad-CAM attribution map show and not show?',
    ]
    if abstained:
        followups.insert(0, 'Why did the uncertainty engine abstain on this scan?')
    elif evidence_status == 'available':
        followups.insert(0, 'What approved literature supports or qualifies this screening signal?')
    if mode == 'teaching':
        followups.append('Explain consolidation vs atelectasis and how vital signs affect assessment.')
    return followups[:4]


def run_bounded_case_orchestration(
    *,
    analysis: Analysis,
    user,
    context: dict[str, Any],
    question: str = '',
    request_id: str = '',
    record_events: bool = True,
) -> dict[str, Any]:
    """Execute the 6-component controlled pipeline cleanly without modifying AI predictions."""
    total_start = time.perf_counter()
    stage_timings: dict[str, float] = {}
    _ensure_corpus_ready()

    model_output = analysis.model_output if isinstance(analysis.model_output, dict) else {}
    quality = analysis.quality_result if isinstance(analysis.quality_result, dict) else {}
    uncertainty = model_output.get('uncertainty') if isinstance(model_output.get('uncertainty'), dict) else {}
    abstention = model_output.get('abstention') if isinstance(model_output.get('abstention'), dict) else {}

    # Component 1: Input Guardrails
    t0 = time.perf_counter()
    input_check = validate_input_guardrails(question)
    stage_timings['inputGuardrailMs'] = round((time.perf_counter() - t0) * 1000, 2)

    if not input_check['passed']:
        unsupported_msg = input_check['reason']
        policy = ContextPolicyEngine.evaluate(
            clinical_task=context.get('clinicalTask', 'diagnostic_review'),
            clinical_setting=context.get('clinicalSetting', 'outpatient'),
            urgency=context.get('urgency', 'routine'),
            assistance_mode=context.get('assistanceMode', 'focused_review'),
            explanation_depth=context.get('explanationDepth', 'standard'),
            evidence_level=context.get('evidenceLevel', 'summary'),
            quality_result=quality,
            model_output=model_output,
            uncertainty=uncertainty,
            abstention=abstention,
            evidence={'status': 'unavailable', 'citations': []},
            analysis_status=analysis.status,
            human_review_status=analysis.human_review_status,
        )
        fallback_exp = GroundedFallbackExplanationAdapter.generate(
            policy_output=policy,
            quality_result=quality,
            model_output=model_output,
            uncertainty=uncertainty,
            abstention=abstention,
            evidence_bundle={'status': 'insufficient_evidence', 'citations': []},
            question='',
            unsupported_questions=[unsupported_msg],
        )
        return {
            'status': input_check['state'],
            'blocked': True,
            'policy': policy,
            'evidence': {'status': 'insufficient_evidence', 'citations': [], 'message': unsupported_msg},
            'explanation': fallback_exp.model_dump(),
            'guardrails': {
                'input': input_check,
                'retrieval': {'passed': False, 'state': input_check['state'], 'verifiedCitations': []},
                'output': {'passed': False, 'state': input_check['state'], 'reasons': [unsupported_msg]},
            },
            'sourceBreakdown': {
                'modelDerived': ['Automated predictions/uncertainty were not modified.'],
                'retrievedLiterature': [],
                'educational': [],
                'clinicianAuthored': [],
                'unsupported': [unsupported_msg],
            },
            'followUpQuestions': _suggested_followups(policy['assistanceMode'], bool(abstention.get('abstained')), 'insufficient_evidence'),
            'timingsMs': {**stage_timings, 'totalMs': round((time.perf_counter() - total_start) * 1000, 2)},
        }

    sanitized_q = input_check['sanitizedInput']

    # Component 2: Evidence Retrieval + Retrieval Guardrails
    t0 = time.perf_counter()
    query_str = build_clinical_query(
        question=sanitized_q,
        model_output=model_output,
        quality_result=quality,
        uncertainty=uncertainty,
        abstention=abstention,
        clinical_context=context,
    )
    raw_retrieval = retrieve_evidence(query_str, top_k=4, mode='hybrid_rerank', min_relevance_score=0.18)
    retrieval_check = validate_retrieval_guardrails(raw_retrieval)
    verified_citations = retrieval_check['verifiedCitations']
    evidence_bundle = {
        **raw_retrieval,
        'status': 'available' if retrieval_check['passed'] else 'insufficient_evidence',
        'citations': verified_citations,
        'guardrailState': retrieval_check['state'],
    }
    stage_timings['retrievalMs'] = round((time.perf_counter() - t0) * 1000, 2)

    # Component 3: Context Assessment Policy Engine
    t0 = time.perf_counter()
    disputes = [
        {
            'id': str(d.id),
            'version': d.version,
            'clinicianAssessment': d.clinician_assessment,
            'disagreementReasons': d.disagreement_reasons,
            'createdAt': d.created_at.isoformat(),
        }
        for d in analysis.disagreement_records.all()[:20]
    ]
    history = [
        {'eventType': e.event_type, 'createdAt': e.created_at.isoformat()}
        for e in analysis.events.all().order_by('sequence', 'created_at')[:30]
    ]
    policy = ContextPolicyEngine.evaluate(
        clinical_task=context.get('clinicalTask', 'diagnostic_review'),
        clinical_setting=context.get('clinicalSetting', 'outpatient'),
        urgency=context.get('urgency', 'routine'),
        assistance_mode=context.get('assistanceMode', 'focused_review'),
        explanation_depth=context.get('explanationDepth', 'standard'),
        evidence_level=context.get('evidenceLevel', 'summary'),
        quality_result=quality,
        model_output=model_output,
        uncertainty=uncertainty,
        abstention=abstention,
        evidence=evidence_bundle,
        review_history=history,
        disagreements=disputes,
        analysis_status=analysis.status,
        human_review_status=analysis.human_review_status,
    )
    stage_timings['contextPolicyMs'] = round((time.perf_counter() - t0) * 1000, 2)

    # Component 4: Structured Explanation Generation
    t0 = time.perf_counter()
    explanation: StructuredExplanation = generate_structured_explanation(
        policy_output=policy,
        quality_result=quality,
        model_output=model_output,
        uncertainty=uncertainty,
        abstention=abstention,
        evidence_bundle=evidence_bundle,
        question=sanitized_q,
    )
    stage_timings['explanationMs'] = round((time.perf_counter() - t0) * 1000, 2)

    # Component 5: Output Safety Verification (with fail-safe deterministic fallback on LLM violation)
    t0 = time.perf_counter()
    output_check = validate_output_guardrails(
        explanation,
        verified_citations=verified_citations,
        abstention=abstention,
        uncertainty=uncertainty,
    )
    if not output_check['passed'] and explanation.provider != GroundedFallbackExplanationAdapter.name:
        explanation = GroundedFallbackExplanationAdapter.generate(
            policy_output=policy,
            quality_result=quality,
            model_output=model_output,
            uncertainty=uncertainty,
            abstention=abstention,
            evidence_bundle=evidence_bundle,
            question=sanitized_q,
            unsupported_questions=output_check['reasons'],
        )
        output_check = validate_output_guardrails(
            explanation,
            verified_citations=verified_citations,
            abstention=abstention,
            uncertainty=uncertainty,
        )
    stage_timings['outputGuardrailMs'] = round((time.perf_counter() - t0) * 1000, 2)

    overall_state = output_check['state'] if not output_check['passed'] else (
        'insufficient_evidence' if not retrieval_check['passed'] else 'passed'
    )

    # Component 6: Auditable Recording (strictly non-PHI)
    if record_events and user is not None:
        AnalysisEvent.objects.create(
            analysis=analysis,
            user=user,
            event_type='rag_evidence_retrieved',
            payload={
                'retrievalMode': raw_retrieval.get('mode'),
                'status': evidence_bundle['status'],
                'evidenceIds': [str(c['evidenceId']) for c in verified_citations],
                'policyVersion': CONTEXT_POLICY_VERSION,
                'explanationVersion': EXPLANATION_ENGINE_VERSION,
                'guardrailState': overall_state,
            },
            request_id=request_id,
        )

    source_breakdown = {
        'modelDerived': [explanation.modelFindings, explanation.uncertaintyInformation],
        'retrievedLiterature': [
            f"[{c['evidenceId']}] {c['documentTitle']} ({c['sectionReference']})"
            for c in verified_citations
        ],
        'educational': policy['sections'].get('medicalTerminology', []) if policy['assistanceMode'] == 'teaching' else [],
        'clinicianAuthored': [
            f"Review status: {analysis.human_review_status}",
            *( [f"Clinician rationale recorded ({len(disputes)} disagreement record(s))"] if (analysis.review_rationale or disputes) else [] ),
        ],
        'unsupported': explanation.unsupportedOrUnansweredQuestions,
    }

    return {
        'status': overall_state,
        'blocked': False,
        'policy': policy,
        'evidence': evidence_bundle,
        'explanation': explanation.model_dump(),
        'guardrails': {
            'input': input_check,
            'retrieval': {
                'passed': retrieval_check['passed'],
                'state': retrieval_check['state'],
                'rejectedReasons': retrieval_check.get('rejectedReasons', []),
            },
            'output': output_check,
        },
        'sourceBreakdown': source_breakdown,
        'followUpQuestions': _suggested_followups(policy['assistanceMode'], bool(abstention.get('abstained')), evidence_bundle['status']),
        'timingsMs': {**stage_timings, 'totalMs': round((time.perf_counter() - total_start) * 1000, 2)},
    }


@transaction.atomic
def execute_case_copilot_turn(
    *,
    analysis: Analysis,
    user,
    question: str,
    context: dict[str, Any],
    request_id: str = '',
) -> dict[str, Any]:
    """Run a persisted, case-scoped copilot turn with context-window summarization."""
    previous_turns = list(analysis.copilot_turns.all().order_by('turn_index'))
    next_index = (previous_turns[-1].turn_index + 1) if previous_turns else 1

    orchestrated = run_bounded_case_orchestration(
        analysis=analysis,
        user=user,
        context=context,
        question=question,
        request_id=request_id,
        record_events=False,
    )

    sanitized_q = orchestrated['guardrails']['input'].get('sanitizedInput') or question.strip()[:500]
    ev_ids = orchestrated['explanation'].get('supportingEvidenceIds') or []
    summary = _summarize_conversation(previous_turns)
    latency_ms = orchestrated['timingsMs']['totalMs']

    turn = CaseCopilotTurn.objects.create(
        analysis=analysis,
        user=user,
        turn_index=next_index,
        question=sanitized_q,
        answer_payload=orchestrated,
        guardrail_state=orchestrated['status'],
        evidence_ids=ev_ids,
        conversation_summary=summary,
        latency_ms=latency_ms,
    )

    AnalysisEvent.objects.create(
        analysis=analysis,
        user=user,
        event_type='copilot_query',
        payload={
            'turnIndex': next_index,
            'guardrailState': orchestrated['status'],
            'evidenceIds': ev_ids,
            'provider': orchestrated['explanation'].get('provider'),
            'assistanceMode': orchestrated['policy'].get('assistanceMode'),
        },
        request_id=request_id,
    )

    return {
        'turnId': str(turn.id),
        'turnIndex': turn.turn_index,
        'question': turn.question,
        'conversationSummary': summary,
        'result': orchestrated,
        'createdAt': turn.created_at.isoformat(),
    }
