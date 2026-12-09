"""Decision Replay Engine reconstructing observable case decisions and audit state."""

from __future__ import annotations

from typing import Any

from knowledge_service.explanation_engine import EXPLANATION_ENGINE_VERSION

from .adaptive_policy import CONTEXT_POLICY_VERSION
from .models import Analysis, AnalysisEvent


def build_decision_replay(analysis: Analysis) -> dict[str, Any]:
    """Assemble an interactive, observable case replay without leaking internal CoT."""
    model_output = analysis.model_output if isinstance(analysis.model_output, dict) else {}
    quality = analysis.quality_result if isinstance(analysis.quality_result, dict) else {}
    uncertainty = model_output.get('uncertainty') if isinstance(model_output.get('uncertainty'), dict) else {}
    abstention = model_output.get('abstention') if isinstance(model_output.get('abstention'), dict) else {}
    context = analysis.assistance_context if isinstance(analysis.assistance_context, dict) else {}

    events = list(analysis.events.select_related('user').order_by('sequence', 'created_at', 'id'))
    disputes = list(analysis.disagreement_records.select_related('clinician').order_by('version', 'created_at'))
    copilot_turns = list(analysis.copilot_turns.order_by('turn_index', 'created_at'))
    audit_integrity = AnalysisEvent.verify_chain(analysis.id)

    evidence_ids_seen: list[str] = []
    guardrail_results: list[dict[str, Any]] = []
    timeline: list[dict[str, Any]] = []

    for event in events:
        payload = event.payload if isinstance(event.payload, dict) else {}
        if isinstance(payload.get('evidenceIds'), list):
            for eid in payload['evidenceIds']:
                if eid not in evidence_ids_seen:
                    evidence_ids_seen.append(str(eid))
        if payload.get('guardrailState'):
            guardrail_results.append({
                'eventId': str(event.id),
                'eventType': event.event_type,
                'guardrailState': payload.get('guardrailState'),
                'timestamp': event.created_at.isoformat(),
            })

        timeline.append({
            'sequence': event.sequence,
            'eventId': str(event.id),
            'eventType': event.event_type,
            'actor': getattr(event.user, 'username', None) or 'system',
            'requestId': event.request_id,
            'details': payload,
            'eventHash': event.event_hash,
            'previousHash': event.previous_hash,
            'timestamp': event.created_at.isoformat(),
        })

    return {
        'analysisId': str(analysis.id),
        'createdAt': analysis.created_at.isoformat(),
        'completedAt': analysis.completed_at.isoformat() if analysis.completed_at else None,
        'auditChainIntegrity': audit_integrity,
        'modelGovernance': {
            'modelId': model_output.get('modelId', ''),
            'modelName': analysis.model_name,
            'modelVersion': analysis.model_version,
            'preprocessingVersion': model_output.get('preprocessingVersion', ''),
            'contextPolicyVersion': CONTEXT_POLICY_VERSION,
            'explanationVersion': EXPLANATION_ENGINE_VERSION,
            'retrievalConfiguration': {
                'mode': 'hybrid_rerank',
                'topK': 4,
                'minRelevanceScore': 0.18,
            },
        },
        'clinicalContextSnapshot': {
            'assistanceContext': context,
            'inputQualityAssessment': {
                'status': quality.get('status', 'not_evaluated'),
                'decisionState': quality.get('decisionState'),
                'reasons': quality.get('reasons', []),
            },
            'originalModelFindings': {
                'rawScore': model_output.get('rawScore'),
                'predictions': (
                    model_output.get('analysis', {}).get('imageModel', {}).get('predictions', [])
                    if isinstance(model_output.get('analysis'), dict)
                    else []
                ),
                'calibration': model_output.get('calibration'),
                'uncertainty': uncertainty,
                'abstention': abstention,
                'analysisStatus': analysis.status,
            },
        },
        'evidenceRetrievedIds': evidence_ids_seen,
        'guardrailVerifications': guardrail_results,
        'clinicianCollaboration': {
            'humanReviewStatus': analysis.human_review_status,
            'reviewAgreement': analysis.review_agreement,
            'reviewRationale': analysis.review_rationale,
            'correctionReason': analysis.correction_reason,
            'finalDecision': analysis.final_decision,
            'copilotTurnCount': len(copilot_turns),
            'disagreementCount': len(disputes),
            'disagreements': [
                {
                    'id': str(d.id),
                    'version': d.version,
                    'clinician': getattr(d.clinician, 'username', ''),
                    'clinicianAssessment': d.clinician_assessment,
                    'clinicianObservation': d.clinician_observation,
                    'disagreementReasons': d.disagreement_reasons,
                    'escalatedForReview': d.escalated_for_review,
                    'createdAt': d.created_at.isoformat(),
                }
                for d in disputes
            ],
        },
        'timeline': timeline,
        'policyNotice': 'Decision replay records observable policy decisions, evidence IDs, and human actions; internal chain-of-thought is never stored or exposed.',
    }
