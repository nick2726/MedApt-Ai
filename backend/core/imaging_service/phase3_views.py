"""Phase 3 REST endpoints: Adaptive Mode Switch, Case Copilot, Disagreements, Replay, and MCP."""

from __future__ import annotations

from django.views.decorators.csrf import csrf_protect
from rest_framework import status
from rest_framework.decorators import (
    api_view,
    authentication_classes,
    permission_classes,
    throttle_classes,
)
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from auth_service.authentication import CookieJWTAuthentication

from .context_validation import parse_assistance_context
from .copilot import execute_case_copilot_turn, run_bounded_case_orchestration
from .mcp_tools import invoke_mcp_tool, list_mcp_tools
from .models import Analysis, AnalysisEvent, CuratedFeedbackRecord, DisagreementRecord
from .replay import build_decision_replay
from .serializers import DisagreementRecordSerializer
from .views import _request_id, _workflow_queryset


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@throttle_classes([ScopedRateThrottle])
@csrf_protect
def adapt_analysis_mode(request, analysis_id):
    """Switch assistance mode/context on an existing case without re-running the image CNN."""
    try:
        analysis = _workflow_queryset(request.user).get(id=analysis_id)
    except Analysis.DoesNotExist:
        return Response({'error': 'Analysis not found'}, status=status.HTTP_404_NOT_FOUND)

    context, err = parse_assistance_context(request.data)
    if err:
        return Response({'error': err}, status=status.HTTP_400_BAD_REQUEST)

    analysis.assistance_context = context
    analysis.save(update_fields=['assistance_context'])

    request_id = _request_id(request)
    orchestrated = run_bounded_case_orchestration(
        analysis=analysis,
        user=request.user,
        context=context,
        question=str(request.data.get('question') or ''),
        request_id=request_id,
        record_events=False,
    )
    AnalysisEvent.objects.create(
        analysis=analysis,
        user=request.user,
        event_type='context_mode_switched',
        payload={
            'assistanceMode': orchestrated['policy']['assistanceMode'],
            'clinicalTask': context.get('clinicalTask'),
            'clinicalSetting': context.get('clinicalSetting'),
            'urgency': context.get('urgency'),
            'policyVersion': orchestrated['policy']['policyVersion'],
            'evidenceIds': orchestrated['explanation'].get('supportingEvidenceIds', []),
        },
        request_id=request_id,
    )
    return Response(orchestrated, status=status.HTTP_200_OK)


adapt_analysis_mode.cls.throttle_scope = 'actions'


@api_view(['GET', 'POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@throttle_classes([ScopedRateThrottle])
@csrf_protect
def case_copilot(request, analysis_id):
    """Case-scoped evidence-grounded Q&A endpoint preserving conversation history & guardrails."""
    try:
        analysis = _workflow_queryset(request.user).get(id=analysis_id)
    except Analysis.DoesNotExist:
        return Response({'error': 'Analysis not found'}, status=status.HTTP_404_NOT_FOUND)

    if request.method == 'GET':
        turns = list(analysis.copilot_turns.order_by('turn_index', 'created_at'))
        return Response({
            'analysisId': str(analysis.id),
            'turnCount': len(turns),
            'conversationSummary': turns[-1].conversation_summary if turns else '',
            'turns': [
                {
                    'turnId': str(t.id),
                    'turnIndex': t.turn_index,
                    'question': t.question,
                    'guardrailState': t.guardrail_state,
                    'evidenceIds': t.evidence_ids,
                    'result': t.answer_payload,
                    'createdAt': t.created_at.isoformat(),
                }
                for t in turns
            ],
        }, status=status.HTTP_200_OK)

    question = str(request.data.get('question') or '').strip()
    if not question:
        return Response({'error': 'A clinician question is required.'}, status=status.HTTP_400_BAD_REQUEST)

    context = analysis.assistance_context if isinstance(analysis.assistance_context, dict) else {}
    if request.data.get('assistanceContext'):
        parsed, err = parse_assistance_context(request.data)
        if err:
            return Response({'error': err}, status=status.HTTP_400_BAD_REQUEST)
        context = parsed

    turn = execute_case_copilot_turn(
        analysis=analysis,
        user=request.user,
        question=question,
        context=context,
        request_id=_request_id(request),
    )
    return Response(turn, status=status.HTTP_200_OK)


case_copilot.cls.throttle_scope = 'actions'


@api_view(['GET', 'POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@throttle_classes([ScopedRateThrottle])
@csrf_protect
def analysis_disagreements(request, analysis_id):
    """Dedicated Doctor-AI disagreement workflow preserving original AI output immutably."""
    try:
        analysis = _workflow_queryset(request.user).get(id=analysis_id)
    except Analysis.DoesNotExist:
        return Response({'error': 'Analysis not found'}, status=status.HTTP_404_NOT_FOUND)

    if request.method == 'GET':
        records = analysis.disagreement_records.select_related('clinician').order_by('version', 'created_at')
        return Response({
            'analysisId': str(analysis.id),
            'count': records.count(),
            'records': DisagreementRecordSerializer(records, many=True).data,
        }, status=status.HTTP_200_OK)

    if analysis.human_review_status == 'finalized':
        return Response({'error': 'Finalized analyses cannot record new disagreements.'}, status=status.HTTP_409_CONFLICT)

    assessment = str(request.data.get('clinicianAssessment') or '').strip()
    observation = str(request.data.get('clinicianObservation') or '').strip()
    reasons = request.data.get('disagreementReasons') or []
    evidence_ids = request.data.get('supportingEvidenceIds') or []
    escalate = bool(request.data.get('escalatedForReview', False))

    if not assessment or not observation:
        return Response(
            {'error': 'clinicianAssessment and clinicianObservation are required.'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if not isinstance(reasons, list):
        reasons = [str(reasons)]

    mo = analysis.model_output if isinstance(analysis.model_output, dict) else {}
    original_snapshot = {
        'rawScore': mo.get('rawScore'),
        'predictions': mo.get('analysis', {}).get('imageModel', {}).get('predictions', []) if isinstance(mo.get('analysis'), dict) else [],
        'uncertainty': mo.get('uncertainty'),
        'abstention': mo.get('abstention'),
        'modelVersion': analysis.model_version,
    }
    next_version = analysis.disagreement_records.count() + 1
    record = DisagreementRecord.objects.create(
        analysis=analysis,
        clinician=request.user,
        version=next_version,
        original_model_snapshot=original_snapshot,
        clinician_assessment=assessment[:255],
        clinician_observation=observation[:4000],
        disagreement_reasons=[str(r)[:300] for r in reasons[:10]],
        supporting_evidence_ids=[str(eid)[:64] for eid in evidence_ids[:10]],
        escalated_for_review=escalate,
    )

    # Record de-identified feedback sample separately (never triggers weight updates)
    unc_level = str((mo.get('uncertainty') or {}).get('uncertaintyLevel', ''))
    CuratedFeedbackRecord.objects.create(
        analysis=analysis,
        created_by=request.user,
        review_state='additional_review_requested' if escalate else 'corrected',
        image_sha256=analysis.image_sha256,
        original_model_score=mo.get('rawScore') if isinstance(mo.get('rawScore'), (int, float)) else None,
        clinician_label=assessment[:255],
        clinician_rationale=observation[:2000],
        uncertainty_level=unc_level[:32],
        is_approved_for_research=False,
    )

    if escalate:
        analysis.human_review_status = 'additional_review_requested'
        analysis.review_agreement = 'disagree'
        analysis.correction_reason = '; '.join([str(r) for r in reasons[:3]]) or observation[:500]
        analysis.save(update_fields=['human_review_status', 'review_agreement', 'correction_reason'])
    else:
        analysis.review_agreement = 'disagree'
        analysis.save(update_fields=['review_agreement'])

    AnalysisEvent.objects.create(
        analysis=analysis,
        user=request.user,
        event_type='disagreement_recorded',
        payload={
            'disagreementId': str(record.id),
            'version': next_version,
            'escalatedForReview': escalate,
            'evidenceIds': record.supporting_evidence_ids,
        },
        request_id=_request_id(request),
    )

    return Response(DisagreementRecordSerializer(record).data, status=status.HTTP_201_CREATED)


analysis_disagreements.cls.throttle_scope = 'actions'


@api_view(['GET'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def analysis_replay(request, analysis_id):
    """Return full chronological observable Decision Replay for authorized cases."""
    try:
        analysis = _workflow_queryset(request.user).get(id=analysis_id)
    except Analysis.DoesNotExist:
        return Response({'error': 'Analysis not found'}, status=status.HTTP_404_NOT_FOUND)
    return Response(build_decision_replay(analysis), status=status.HTTP_200_OK)


@api_view(['GET'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def feedback_dataset_list(request):
    """Inspect separately governed de-identified clinician feedback records (never auto-retrained)."""
    qs = (
        CuratedFeedbackRecord.objects.all()
        if getattr(request.user, 'has_reviewer_privileges', request.user.is_staff)
        else CuratedFeedbackRecord.objects.filter(created_by=request.user)
    )
    items = [
        {
            'id': str(item.id),
            'analysisId': str(item.analysis_id),
            'reviewState': item.review_state,
            'imageSha256': item.image_sha256,
            'originalModelScore': item.original_model_score,
            'clinicianLabel': item.clinician_label,
            'uncertaintyLevel': item.uncertainty_level,
            'isApprovedForResearch': item.is_approved_for_research,
            'createdAt': item.created_at.isoformat(),
        }
        for item in qs[:100]
    ]
    return Response({
        'count': len(items),
        'autoRetrainingEnabled': False,
        'records': items,
    }, status=status.HTTP_200_OK)


@api_view(['GET', 'POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@throttle_classes([ScopedRateThrottle])
@csrf_protect
def mcp_tools_endpoint(request):
    """Restricted read-only MCP tool catalog and schema-validated dispatcher."""
    if request.method == 'GET':
        return Response({
            'protocol': 'restricted-readonly-mcp-v1',
            'rationale': 'Standardized schema-validated read-only interface for approved literature, model card, metrics, and authorized case summaries.',
            'tools': list_mcp_tools(),
        }, status=status.HTTP_200_OK)

    tool_name = str(request.data.get('tool') or '').strip()
    arguments = request.data.get('arguments')
    if arguments is not None and not isinstance(arguments, dict):
        return Response({'error': 'arguments must be a JSON object.'}, status=status.HTTP_400_BAD_REQUEST)

    code, body = invoke_mcp_tool(
        tool_name=tool_name,
        arguments=arguments,
        user=request.user,
        request_id=_request_id(request),
    )
    return Response(body, status=code)


mcp_tools_endpoint.cls.throttle_scope = 'actions'
