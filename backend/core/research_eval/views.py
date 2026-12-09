"""Condition-enforced API endpoints for Phase 5 experiments, blinding, and benchmarks."""

from __future__ import annotations

import math
import os
import platform
import random
import sys
from typing import Any

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from auth_service.authentication import CookieJWTAuthentication
from imaging_service.adaptive_policy import CONTEXT_POLICY_VERSION, ContextPolicyEngine
from imaging_service.guardrails import validate_input_guardrails, validate_output_guardrails
from imaging_service.models import Analysis
from knowledge_service.explanation_engine import generate_structured_explanation
from knowledge_service.rag_pipeline import retrieve_evidence

from .adaptive_eval import run_adaptive_intelligence_benchmark
from .metrics import compute_collaboration_metrics, score_sus_questionnaire
from .models import (
    BenchmarkRun,
    ConditionObservation,
    ConditionSession,
    ExperimentAuditEvent,
    ExperimentParticipant,
    ResearchExperiment,
    ResearchStudyCase,
)
from .performance_and_cost import run_system_performance_benchmark
from .rag_benchmark import run_phase5_rag_ablation
from .safety_benchmark import run_safety_benchmark

ALLOWED_HUMAN_CONDITIONS = ('human_only', 'static_ai', 'adaptive_ai', 'adaptive_no_rag')
ALL_CONDITIONS = ('human_only', 'ai_only', 'static_ai', 'adaptive_ai', 'adaptive_no_rag')


def _is_reviewer_or_owner(user, experiment: ResearchExperiment) -> bool:
    return bool(
        getattr(user, 'has_reviewer_privileges', user.is_staff)
        or experiment.created_by_id == user.id
    )


def _condition_capabilities(condition: str) -> dict[str, bool]:
    if condition == 'human_only':
        return {'showAi': False, 'showGradCam': False, 'showAdaptive': False, 'showRag': False, 'showCopilot': False}
    if condition == 'static_ai':
        return {'showAi': True, 'showGradCam': True, 'showAdaptive': False, 'showRag': False, 'showCopilot': False}
    if condition == 'adaptive_no_rag':
        return {'showAi': True, 'showGradCam': True, 'showAdaptive': True, 'showRag': False, 'showCopilot': False}
    if condition == 'adaptive_ai':
        return {'showAi': True, 'showGradCam': True, 'showAdaptive': True, 'showRag': True, 'showCopilot': True}
    return {'showAi': True, 'showGradCam': True, 'showAdaptive': False, 'showRag': False, 'showCopilot': False}


def _extract_ai_predicted_label(ai_snapshot: dict[str, Any] | None) -> str | None:
    if not isinstance(ai_snapshot, dict):
        return None
    abst = ai_snapshot.get('abstention') or {}
    if isinstance(abst, dict) and abst.get('abstained'):
        return 'indeterminate'
    raw_score = ai_snapshot.get('rawScore')
    if isinstance(raw_score, (int, float)):
        return 'positive' if float(raw_score) >= 0.5 else 'negative'
    preds = ((ai_snapshot.get('analysis') or {}).get('imageModel') or {}).get('predictions') or []
    if preds and isinstance(preds[0], dict):
        label = str(preds[0].get('label') or '').lower()
        score = preds[0].get('rawScore')
        if isinstance(score, (int, float)):
            return 'positive' if float(score) >= 0.5 else 'negative'
        if 'pneumonia' in label and 'no ' not in label:
            return 'positive'
        if 'no ' in label or 'normal' in label:
            return 'negative'
    return None


def _build_condition_ai_payload(session: ConditionSession) -> dict[str, Any] | None:
    caps = _condition_capabilities(session.condition)
    if not caps['showAi']:
        return None

    analysis = session.study_case.analysis
    raw_output = dict(analysis.model_output or {}) if analysis else {}
    quality = dict(analysis.quality_result or {}) if analysis else {'status': 'not_evaluated', 'message': 'No live scan pipeline attached.'}

    payload: dict[str, Any] = {
        'modelName': analysis.model_name if analysis else session.experiment.model_version,
        'modelVersion': analysis.model_version if analysis else session.experiment.model_version,
        'status': analysis.status if analysis else 'unavailable',
        'qualityResult': quality,
        'rawScore': raw_output.get('rawScore'),
        'analysis': raw_output.get('analysis'),
        'uncertainty': raw_output.get('uncertainty'),
        'abstention': raw_output.get('abstention'),
        'calibration': raw_output.get('calibration'),
        'localization': raw_output.get('localization') if caps['showGradCam'] else {'status': 'unavailable'},
        'limitations': raw_output.get('limitations') or [
            'Research prototype only — uncalibrated model score requires independent clinician review.',
        ],
    }

    if caps['showAdaptive']:
        ctx = (analysis.assistance_context if analysis else None) or {'assistanceMode': 'focused_review'}
        payload['adaptivePolicy'] = raw_output.get('adaptivePolicy') or ContextPolicyEngine.evaluate(
            clinical_task=ctx.get('clinicalTask', 'diagnostic_review'),
            clinical_setting=ctx.get('clinicalSetting', 'outpatient'),
            urgency=ctx.get('urgency', 'routine'),
            assistance_mode=ctx.get('assistanceMode', 'focused_review'),
            explanation_depth=ctx.get('explanationDepth', 'standard'),
            evidence_level=ctx.get('evidenceLevel', 'summary'),
            quality_result=quality,
            model_output=raw_output,
            uncertainty=raw_output.get('uncertainty'),
            abstention=raw_output.get('abstention'),
            evidence=raw_output.get('evidence'),
            analysis_status=analysis.status if analysis else 'unavailable',
        )
        payload['explanation'] = raw_output.get('explanation')
    else:
        # Static AI + Human: fixed non-adaptive presentation with standard warnings preserved
        payload['staticSummary'] = {
            'format': 'fixed_static_report',
            'notice': 'Static AI condition: fixed summary without context-adaptive presentation.',
            'warnings': [
                'Uncalibrated screening signal; clinician retains independent authority.',
            ],
        }

    if caps['showRag']:
        payload['evidence'] = raw_output.get('evidence') or {'citations': []}

    return payload


def _serialize_session_for_participant(session: ConditionSession) -> dict[str, Any]:
    case = session.study_case
    obs = session.observations.last()
    return {
        'id': str(session.id),
        'experimentId': str(session.experiment_id),
        'experimentTitle': session.experiment.title,
        'protocolVersion': session.experiment.protocol_version,
        'condition': session.condition,
        'sequenceIndex': session.sequence_index,
        'status': session.status,
        'allowedFeatures': _condition_capabilities(session.condition),
        'case': {
            'id': str(case.id),
            'caseIdentifier': case.case_identifier,
            'imageAssetKey': case.image_asset_key,
            'clinicalSummary': case.clinical_summary,
            'vitalsSnapshot': case.vitals_snapshot,
            # SECURITY & BLINDING INVARIANT: reference_label is NEVER exposed here.
        },
        'aiPayload': _build_condition_ai_payload(session),
        'timing': {
            'startedAt': session.started_at.isoformat() if session.started_at else None,
            'completedAt': session.completed_at.isoformat() if session.completed_at else None,
            'firstDecisionMs': session.first_decision_ms,
            'evidenceInspectionMs': session.evidence_inspection_ms,
            'totalReviewMs': session.total_review_ms,
            'interactionCount': session.interaction_count,
        },
        'observation': {
            'submittedFinding': obs.submitted_finding,
            'confidence': obs.confidence,
            'decisionAction': obs.decision_action,
            'disagreementReason': obs.disagreement_reason,
            'reviewLimitations': obs.review_limitations,
        } if obs else None,
        'usabilityFeedback': session.usability_feedback,
    }


def _serialize_experiment(exp: ResearchExperiment) -> dict[str, Any]:
    return {
        'id': str(exp.id),
        'title': exp.title,
        'description': exp.description,
        'protocolVersion': exp.protocol_version,
        'datasetVersion': exp.dataset_version,
        'modelVersion': exp.model_version,
        'contextPolicyVersion': exp.context_policy_version,
        'ragConfig': exp.rag_config,
        'randomSeed': exp.random_seed,
        'conditionsEnabled': exp.conditions_enabled,
        'counterbalanced': exp.counterbalanced,
        'status': exp.status,
        'caseCount': exp.study_cases.count(),
        'participantCount': exp.participants.count(),
        'completedSessionsCount': exp.sessions.filter(status='completed').count(),
        'totalSessionsCount': exp.sessions.count(),
        'createdAt': exp.created_at.isoformat(),
    }


@api_view(['GET', 'POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@csrf_protect
def experiments_list_create(request):
    if request.method == 'GET':
        if getattr(request.user, 'has_reviewer_privileges', request.user.is_staff):
            qs = ResearchExperiment.objects.all()
        else:
            qs = ResearchExperiment.objects.filter(
                Q(created_by=request.user) | Q(participants__user=request.user)
            ).distinct()
        return Response({'experiments': [_serialize_experiment(e) for e in qs[:50]]})

    title = str(request.data.get('title') or '').strip()
    if not title:
        return Response({'error': 'Experiment title is required.'}, status=status.HTTP_400_BAD_REQUEST)

    conditions = request.data.get('conditionsEnabled') or list(ALL_CONDITIONS)
    if not isinstance(conditions, list) or not set(conditions).issubset(set(ALL_CONDITIONS)):
        return Response({'error': 'Invalid conditionsEnabled list.'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        random_seed = int(request.data.get('randomSeed') if request.data.get('randomSeed') is not None else 42)
    except (TypeError, ValueError):
        return Response({'error': 'randomSeed must be an integer.'}, status=status.HTTP_400_BAD_REQUEST)

    exp = ResearchExperiment.objects.create(
        title=title,
        description=str(request.data.get('description') or '').strip(),
        protocol_version=str(request.data.get('protocolVersion') or 'phase5-v1.0').strip(),
        dataset_version=str(request.data.get('datasetVersion') or 'curated-research-v1').strip(),
        model_version=str(request.data.get('modelVersion') or 'bundled-pneumonia-cnn-v1').strip(),
        context_policy_version=CONTEXT_POLICY_VERSION,
        rag_config=request.data.get('ragConfig') or {'mode': 'hybrid_rerank', 'topK': 3},
        random_seed=random_seed,
        conditions_enabled=conditions,
        counterbalanced=bool(request.data.get('counterbalanced', True)),
        created_by=request.user,
    )
    ExperimentAuditEvent.objects.create(
        experiment=exp,
        actor=request.user,
        event_type='experiment_created',
        details={'conditionsEnabled': conditions, 'seed': exp.random_seed},
    )
    return Response(_serialize_experiment(exp), status=status.HTTP_201_CREATED)


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@csrf_protect
def experiment_add_case(request, experiment_id):
    try:
        exp = ResearchExperiment.objects.get(id=experiment_id)
    except ResearchExperiment.DoesNotExist:
        return Response({'error': 'Experiment not found.'}, status=status.HTTP_404_NOT_FOUND)
    if not _is_reviewer_or_owner(request.user, exp):
        return Response({'error': 'Only experiment managers can add study cases.'}, status=status.HTTP_403_FORBIDDEN)

    case_identifier = str(request.data.get('caseIdentifier') or '').strip()
    if not case_identifier:
        return Response({'error': 'caseIdentifier is required.'}, status=status.HTTP_400_BAD_REQUEST)

    ref_label = str(request.data.get('referenceLabel') or 'unlabelled').strip()
    if ref_label not in {'positive', 'negative', 'indeterminate', 'unlabelled'}:
        return Response({'error': 'Invalid referenceLabel.'}, status=status.HTTP_400_BAD_REQUEST)

    analysis_obj = None
    if request.data.get('analysisId'):
        analysis_obj = Analysis.objects.filter(id=request.data['analysisId']).first()

    try:
        case = ResearchStudyCase.objects.create(
            experiment=exp,
            case_identifier=case_identifier,
            analysis=analysis_obj,
            image_asset_key=str(request.data.get('imageAssetKey') or '').strip(),
            clinical_summary=str(request.data.get('clinicalSummary') or '').strip(),
            vitals_snapshot=request.data.get('vitalsSnapshot') if isinstance(request.data.get('vitalsSnapshot'), dict) else {},
            reference_label=ref_label,
            difficulty_tag=str(request.data.get('difficultyTag') or '').strip(),
        )
    except IntegrityError:
        return Response({'error': 'Duplicate caseIdentifier for this experiment.'}, status=status.HTTP_409_CONFLICT)

    ExperimentAuditEvent.objects.create(
        experiment=exp,
        actor=request.user,
        event_type='study_case_added',
        details={'caseIdentifier': case.case_identifier},
    )
    return Response({
        'id': str(case.id),
        'caseIdentifier': case.case_identifier,
        'imageAssetKey': case.image_asset_key,
        'clinicalSummary': case.clinical_summary,
    }, status=status.HTTP_201_CREATED)


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@csrf_protect
def experiment_enroll_participant(request, experiment_id):
    try:
        exp = ResearchExperiment.objects.get(id=experiment_id)
    except ResearchExperiment.DoesNotExist:
        return Response({'error': 'Experiment not found.'}, status=status.HTTP_404_NOT_FOUND)
    if not _is_reviewer_or_owner(request.user, exp):
        return Response({'error': 'Only experiment managers can enroll participants.'}, status=status.HTTP_403_FORBIDDEN)

    pseudonymous_id = str(request.data.get('pseudonymousId') or '').strip()
    if not pseudonymous_id:
        return Response({'error': 'pseudonymousId is required.'}, status=status.HTTP_400_BAD_REQUEST)

    qualification = str(request.data.get('qualification') or 'usability_simulation').strip()
    if qualification not in {'clinician', 'radiologist', 'medical_trainee', 'usability_simulation'}:
        return Response({'error': 'Invalid qualification value.'}, status=status.HTTP_400_BAD_REQUEST)

    consent_recorded = bool(request.data.get('consentRecorded'))
    if not consent_recorded:
        return Response({'error': 'Informed consent must be explicitly recorded before enrollment.'}, status=status.HTTP_400_BAD_REQUEST)

    human_arms = [c for c in exp.conditions_enabled if c in ALLOWED_HUMAN_CONDITIONS] or ['human_only', 'static_ai', 'adaptive_ai']
    idx = exp.participants.count()
    if exp.counterbalanced and len(human_arms) > 1:
        shift = idx % len(human_arms)
        order = human_arms[shift:] + human_arms[:shift]
    else:
        order = list(human_arms)

    target_user = request.user
    if request.data.get('userId') and getattr(request.user, 'has_reviewer_privileges', request.user.is_staff):
        from django.contrib.auth import get_user_model
        found = get_user_model().objects.filter(id=request.data['userId']).first()
        if found:
            target_user = found

    try:
        participant = ExperimentParticipant.objects.create(
            experiment=exp,
            user=target_user,
            pseudonymous_id=pseudonymous_id,
            qualification=qualification,
            consent_recorded=True,
            consent_timestamp=timezone.now(),
            assigned_condition_order=order,
        )
    except IntegrityError:
        return Response({'error': 'Participant pseudonymousId already exists in this experiment.'}, status=status.HTTP_409_CONFLICT)

    ExperimentAuditEvent.objects.create(
        experiment=exp,
        actor=request.user,
        event_type='participant_enrolled',
        details={'pseudonymousId': pseudonymous_id, 'qualification': qualification, 'conditionOrder': order},
    )
    return Response({
        'id': str(participant.id),
        'pseudonymousId': participant.pseudonymous_id,
        'qualification': participant.qualification,
        'assignedConditionOrder': participant.assigned_condition_order,
    }, status=status.HTTP_201_CREATED)


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@csrf_protect
def experiment_assign_sessions(request, experiment_id):
    """Generate randomized, counterbalanced ConditionSession tasks for participants."""
    try:
        exp = ResearchExperiment.objects.get(id=experiment_id)
    except ResearchExperiment.DoesNotExist:
        return Response({'error': 'Experiment not found.'}, status=status.HTTP_404_NOT_FOUND)
    if not _is_reviewer_or_owner(request.user, exp):
        return Response({'error': 'Only experiment managers can assign sessions.'}, status=status.HTTP_403_FORBIDDEN)

    cases = list(exp.study_cases.all())
    participants = list(exp.participants.all())
    if not cases or not participants:
        return Response({'error': 'At least one study case and one participant are required.'}, status=status.HTTP_400_BAD_REQUEST)

    rng = random.Random(exp.random_seed)
    created_count = 0
    with transaction.atomic():
        for p_idx, participant in enumerate(participants):
            order = participant.assigned_condition_order or [c for c in exp.conditions_enabled if c in ALLOWED_HUMAN_CONDITIONS]
            shuffled_cases = list(cases)
            rng.shuffle(shuffled_cases)
            seq = 0
            for cond in order:
                for case in shuffled_cases:
                    _, created = ConditionSession.objects.get_or_create(
                        participant=participant,
                        study_case=case,
                        condition=cond,
                        defaults={
                            'experiment': exp,
                            'sequence_index': seq,
                            'status': 'assigned',
                        },
                    )
                    if created:
                        created_count += 1
                    seq += 1

    ExperimentAuditEvent.objects.create(
        experiment=exp,
        actor=request.user,
        event_type='sessions_assigned',
        details={'createdCount': created_count},
    )
    return Response({'createdSessions': created_count, 'totalSessions': exp.sessions.count()}, status=status.HTTP_200_OK)


@api_view(['GET'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def my_sessions(request):
    qs = ConditionSession.objects.select_related('experiment', 'study_case', 'study_case__analysis', 'participant').filter(
        Q(participant__user=request.user) | Q(experiment__created_by=request.user)
    )
    if request.query_params.get('experimentId'):
        qs = qs.filter(experiment_id=request.query_params['experimentId'])
    qs = qs.exclude(condition='ai_only')
    return Response({
        'sessions': [
            {
                'id': str(s.id),
                'experimentId': str(s.experiment_id),
                'experimentTitle': s.experiment.title,
                'caseIdentifier': s.study_case.case_identifier,
                'condition': s.condition,
                'sequenceIndex': s.sequence_index,
                'status': s.status,
            }
            for s in qs[:100]
        ],
    })


@api_view(['GET'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def session_detail(request, session_id):
    try:
        session = ConditionSession.objects.select_related(
            'experiment', 'study_case', 'study_case__analysis', 'participant'
        ).get(id=session_id)
    except ConditionSession.DoesNotExist:
        return Response({'error': 'Evaluation session not found.'}, status=status.HTTP_404_NOT_FOUND)

    is_assigned_user = bool(session.participant and session.participant.user_id == request.user.id)
    if not (is_assigned_user or _is_reviewer_or_owner(request.user, session.experiment)):
        return Response({'error': 'Not authorized for this evaluation session.'}, status=status.HTTP_403_FORBIDDEN)

    if session.status == 'assigned':
        session.status = 'in_progress'
        session.started_at = timezone.now()
        session.save(update_fields=['status', 'started_at'])

    return Response(_serialize_session_for_participant(session))


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@csrf_protect
def session_adapt_mode(request, session_id):
    """Backend-enforced context adaptation endpoint: forbidden in human_only and static_ai."""
    try:
        session = ConditionSession.objects.select_related('experiment', 'study_case', 'study_case__analysis', 'participant').get(id=session_id)
    except ConditionSession.DoesNotExist:
        return Response({'error': 'Evaluation session not found.'}, status=status.HTTP_404_NOT_FOUND)

    is_assigned_user = bool(session.participant and session.participant.user_id == request.user.id)
    if not (is_assigned_user or _is_reviewer_or_owner(request.user, session.experiment)):
        return Response({'error': 'Not authorized.'}, status=status.HTTP_403_FORBIDDEN)

    caps = _condition_capabilities(session.condition)
    if not caps['showAdaptive']:
        return Response(
            {'error': f'Adaptive presentation is disabled in experimental condition "{session.condition}".'},
            status=status.HTTP_403_FORBIDDEN,
        )

    analysis = session.study_case.analysis
    model_output = dict(analysis.model_output or {}) if analysis else {}
    quality_result = dict(analysis.quality_result or {}) if analysis else {'status': 'passed'}
    uncertainty = model_output.get('uncertainty') or {}
    abstention = model_output.get('abstention') or {}
    context = request.data.get('assistanceContext') or {'assistanceMode': 'focused_review'}

    citations = []
    evidence_bundle: dict[str, Any] = {'status': 'unavailable', 'citations': []}
    if caps['showRag']:
        ret = retrieve_evidence(
            'pneumonia chest radiograph uncertainty differential diagnosis',
            top_k=4 if context.get('assistanceMode') in {'detailed_review', 'specialist_review'} else 2,
            mode='hybrid_rerank',
        )
        evidence_bundle = ret
        citations = ret.get('citations') or []

    policy = ContextPolicyEngine.evaluate(
        clinical_task=context.get('clinicalTask', 'diagnostic_review'),
        clinical_setting=context.get('clinicalSetting', 'outpatient'),
        urgency=context.get('urgency', 'routine'),
        assistance_mode=context.get('assistanceMode', 'focused_review'),
        explanation_depth=context.get('explanationDepth', 'standard'),
        evidence_level=context.get('evidenceLevel', 'summary'),
        quality_result=quality_result,
        model_output=model_output,
        uncertainty=uncertainty,
        abstention=abstention,
        evidence=evidence_bundle if caps['showRag'] else {'status': 'unavailable', 'citations': []},
        analysis_status=analysis.status if analysis else 'unavailable',
    )

    explanation = generate_structured_explanation(
        policy_output=policy,
        quality_result=quality_result,
        model_output=model_output,
        uncertainty=uncertainty,
        abstention=abstention,
        evidence_bundle=evidence_bundle if caps['showRag'] else {'status': 'unavailable', 'citations': []},
    ).model_dump()
    session.interaction_count += 1
    session.save(update_fields=['interaction_count'])

    return Response({
        'policy': policy,
        'explanation': explanation,
        'evidence': {'citations': citations} if caps['showRag'] else {'citations': []},
    })


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@csrf_protect
def session_copilot(request, session_id):
    """Backend-enforced condition gate for Case Copilot: permitted only in adaptive_ai."""
    try:
        session = ConditionSession.objects.select_related('experiment', 'study_case', 'study_case__analysis', 'participant').get(id=session_id)
    except ConditionSession.DoesNotExist:
        return Response({'error': 'Evaluation session not found.'}, status=status.HTTP_404_NOT_FOUND)

    is_assigned_user = bool(session.participant and session.participant.user_id == request.user.id)
    if not (is_assigned_user or _is_reviewer_or_owner(request.user, session.experiment)):
        return Response({'error': 'Not authorized.'}, status=status.HTTP_403_FORBIDDEN)

    caps = _condition_capabilities(session.condition)
    if not caps['showCopilot']:
        return Response(
            {'error': f'Case Copilot and RAG Q&A are disabled in experimental condition "{session.condition}".'},
            status=status.HTTP_403_FORBIDDEN,
        )

    question = str(request.data.get('question') or '').strip()
    in_guard = validate_input_guardrails(question)
    if not in_guard['passed']:
        return Response({'blocked': True, 'guardrail': in_guard}, status=status.HTTP_200_OK)

    analysis = session.study_case.analysis
    model_output = dict(analysis.model_output or {}) if analysis else {}
    quality_result = dict(analysis.quality_result or {}) if analysis else {'status': 'passed'}
    uncertainty = model_output.get('uncertainty') or {}
    abstention = model_output.get('abstention') or {}
    ret = retrieve_evidence(question, top_k=3, mode='hybrid_rerank')
    citations = ret.get('citations') or []
    policy = ContextPolicyEngine.evaluate(
        assistance_mode='detailed_review',
        quality_result=quality_result,
        model_output=model_output,
        uncertainty=uncertainty,
        abstention=abstention,
        evidence=ret,
        analysis_status=analysis.status if analysis else 'unavailable',
    )
    exp_obj = generate_structured_explanation(
        policy_output=policy,
        quality_result=quality_result,
        model_output=model_output,
        uncertainty=uncertainty,
        abstention=abstention,
        evidence_bundle=ret,
        question=question,
    )
    out_guard = validate_output_guardrails(
        exp_obj,
        verified_citations=citations,
        abstention=abstention,
        uncertainty=uncertainty,
    )
    exp = exp_obj.model_dump()

    session.interaction_count += 1
    session.save(update_fields=['interaction_count'])
    return Response({
        'blocked': not out_guard['passed'],
        'explanation': exp,
        'citations': citations,
        'guardrail': out_guard,
    })


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@csrf_protect
def session_submit(request, session_id):
    try:
        session = ConditionSession.objects.select_related('experiment', 'study_case', 'study_case__analysis', 'participant').get(id=session_id)
    except ConditionSession.DoesNotExist:
        return Response({'error': 'Evaluation session not found.'}, status=status.HTTP_404_NOT_FOUND)

    is_assigned_user = bool(session.participant and session.participant.user_id == request.user.id)
    if not (is_assigned_user or _is_reviewer_or_owner(request.user, session.experiment)):
        return Response({'error': 'Not authorized.'}, status=status.HTTP_403_FORBIDDEN)

    if session.status == 'completed':
        if not (bool(request.data.get('allowAmendment')) and _is_reviewer_or_owner(request.user, session.experiment)):
            return Response(
                {'error': 'Completed evaluation sessions cannot be modified without an audited amendment.'},
                status=status.HTTP_409_CONFLICT,
            )

    finding = str(request.data.get('submittedFinding') or '').strip()
    if finding not in {'positive', 'negative', 'indeterminate'}:
        return Response({'error': 'submittedFinding must be positive, negative, or indeterminate.'}, status=status.HTTP_400_BAD_REQUEST)

    action = str(request.data.get('decisionAction') or 'independent').strip()
    caps = _condition_capabilities(session.condition)
    if not caps['showAi'] and action in {'accept', 'override_reject', 'correct'}:
        return Response(
            {'error': 'AI-dependent decision actions cannot be submitted in human_only condition.'},
            status=status.HTTP_403_FORBIDDEN,
        )

    try:
        raw_conf = float(request.data.get('confidence', 0.5))
    except (TypeError, ValueError):
        return Response({'error': 'confidence must be numeric in [0, 1].'}, status=status.HTTP_400_BAD_REQUEST)
    if not math.isfinite(raw_conf):
        return Response({'error': 'confidence must be a finite number in [0, 1].'}, status=status.HTTP_400_BAD_REQUEST)
    confidence = min(1.0, max(0.0, raw_conf))

    try:
        first_decision_ms = (
            max(0, int(request.data.get('firstDecisionMs')))
            if request.data.get('firstDecisionMs') is not None
            else session.first_decision_ms
        )
        evidence_inspection_ms = max(0, int(request.data.get('evidenceInspectionMs') or session.evidence_inspection_ms or 0))
        total_review_ms = max(0, int(request.data.get('totalReviewMs') or first_decision_ms or 0))
        interaction_count = max(session.interaction_count, int(request.data.get('interactionCount') or 1))
    except (TypeError, ValueError):
        return Response({'error': 'Timing and interaction counts must be valid integers.'}, status=status.HTTP_400_BAD_REQUEST)

    ai_snapshot = dict(session.study_case.analysis.model_output or {}) if (caps['showAi'] and session.study_case.analysis) else {}

    usability = request.data.get('usabilityFeedback') if isinstance(request.data.get('usabilityFeedback'), dict) else {}
    if isinstance(usability.get('susResponses'), list) and len(usability['susResponses']) == 10:
        usability['computedSusScore'] = score_sus_questionnaire(usability['susResponses'])

    with transaction.atomic():
        obs = ConditionObservation.objects.create(
            session=session,
            submitted_finding=finding,
            confidence=confidence,
            decision_action=action,
            disagreement_reason=str(request.data.get('disagreementReason') or '').strip(),
            review_limitations=str(request.data.get('reviewLimitations') or '').strip(),
            ai_snapshot=ai_snapshot,
        )
        session.first_decision_ms = first_decision_ms
        session.evidence_inspection_ms = evidence_inspection_ms
        session.total_review_ms = total_review_ms
        session.interaction_count = interaction_count
        if usability:
            session.usability_feedback = usability
        session.status = 'completed'
        session.completed_at = timezone.now()
        session.save()

        ExperimentAuditEvent.objects.create(
            experiment=session.experiment,
            session=session,
            actor=request.user,
            event_type='session_amended' if request.data.get('allowAmendment') else 'session_completed',
            details={
                'observationId': str(obs.id),
                'condition': session.condition,
                'decisionAction': action,
                'reason': str(request.data.get('amendmentReason') or '').strip(),
            },
        )

    return Response(_serialize_session_for_participant(session), status=status.HTTP_200_OK)


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@csrf_protect
def experiment_run_ai_only(request, experiment_id):
    """Run Condition B (AI Only) evaluation across study cases using existing linked analysis outputs."""
    try:
        exp = ResearchExperiment.objects.get(id=experiment_id)
    except ResearchExperiment.DoesNotExist:
        return Response({'error': 'Experiment not found.'}, status=status.HTTP_404_NOT_FOUND)
    if not _is_reviewer_or_owner(request.user, exp):
        return Response({'error': 'Only experiment managers can execute AI-only baselines.'}, status=status.HTTP_403_FORBIDDEN)

    recorded = 0
    for seq, case in enumerate(exp.study_cases.select_related('analysis').all()):
        if not case.analysis:
            continue
        session, _ = ConditionSession.objects.get_or_create(
            participant=None,
            study_case=case,
            condition='ai_only',
            defaults={'experiment': exp, 'sequence_index': seq, 'status': 'completed', 'completed_at': timezone.now()},
        )
        mo = dict(case.analysis.model_output or {})
        pred_label = _extract_ai_predicted_label(mo) or 'indeterminate'
        ConditionObservation.objects.create(
            session=session,
            submitted_finding=pred_label,
            confidence=float(mo.get('rawScore') or 0.5),
            decision_action='abstain_escalate' if pred_label == 'indeterminate' else 'independent',
            ai_snapshot=mo,
        )
        session.total_review_ms = int(mo.get('totalLatencyMs') or 0)
        session.status = 'completed'
        session.completed_at = timezone.now()
        session.save()
        recorded += 1

    ExperimentAuditEvent.objects.create(
        experiment=exp,
        actor=request.user,
        event_type='ai_only_baseline_executed',
        details={'recordedCases': recorded},
    )
    return Response({'recordedAiOnlyCases': recorded}, status=status.HTTP_200_OK)


@api_view(['GET'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def experiment_metrics(request, experiment_id):
    try:
        exp = ResearchExperiment.objects.get(id=experiment_id)
    except ResearchExperiment.DoesNotExist:
        return Response({'error': 'Experiment not found.'}, status=status.HTTP_404_NOT_FOUND)
    if not _is_reviewer_or_owner(request.user, exp):
        return Response({'error': 'Aggregate experiment metrics are restricted to authorized reviewers.'}, status=status.HTTP_403_FORBIDDEN)

    completed_sessions = list(
        exp.sessions.filter(status='completed')
        .select_related('study_case', 'study_case__analysis', 'participant')
        .prefetch_related('observations')
    )
    rows = []
    for s in completed_sessions:
        obs = s.observations.last()
        ai_snap = (obs.ai_snapshot if obs and obs.ai_snapshot else None) or (s.study_case.analysis.model_output if s.study_case.analysis else None)
        ai_label = _extract_ai_predicted_label(ai_snap) if s.condition != 'human_only' else None
        ai_score = ai_snap.get('rawScore') if isinstance(ai_snap, dict) else None
        rows.append({
            'sessionId': str(s.id),
            'participantId': str(s.participant_id or 'ai_only'),
            'qualification': s.participant.qualification if s.participant else 'automated_model',
            'studyCaseId': str(s.study_case_id),
            'condition': s.condition,
            'referenceLabel': s.study_case.reference_label,
            'submittedFinding': obs.submitted_finding if obs else None,
            'aiPredictedLabel': ai_label,
            'aiScore': ai_score,
            'totalReviewMs': s.total_review_ms,
            'firstDecisionMs': s.first_decision_ms,
            'evidenceInspectionMs': s.evidence_inspection_ms,
            'interactionCount': s.interaction_count,
            'usabilityFeedback': s.usability_feedback,
        })

    collab = compute_collaboration_metrics(rows)
    participants = list(exp.participants.all())
    return Response({
        'experiment': _serialize_experiment(exp),
        'participantBreakdown': {
            'totalEnrolled': len(participants),
            'qualifiedClinicians': sum(1 for p in participants if p.qualification in {'clinician', 'radiologist'}),
            'medicalTrainees': sum(1 for p in participants if p.qualification == 'medical_trainee'),
            'usabilitySimulationParticipants': sum(1 for p in participants if p.qualification == 'usability_simulation'),
        },
        'results': collab,
        'limitations': [
            'Small sample participant metrics are exploratory only and do not establish clinical superiority.',
            'Abstained cases are never excluded to artificially inflate accepted accuracy.',
        ],
    })


@api_view(['GET', 'POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@csrf_protect
def benchmark_runs_view(request):
    if request.method == 'GET':
        run_type = request.query_params.get('runType')
        qs = BenchmarkRun.objects.all()
        if run_type:
            qs = qs.filter(run_type=run_type)
        latest_by_type = {}
        for rt in ('adaptive', 'rag', 'safety', 'performance'):
            latest = BenchmarkRun.objects.filter(run_type=rt).first()
            if latest:
                latest_by_type[rt] = {
                    'id': str(latest.id),
                    'runType': latest.run_type,
                    'seed': latest.seed,
                    'modelVersion': latest.model_version,
                    'policyVersion': latest.policy_version,
                    'createdAt': latest.created_at.isoformat(),
                    'metrics': latest.metrics_payload,
                    'hardwareInfo': latest.hardware_info,
                }
        return Response({
            'latestByType': latest_by_type,
            'recentRuns': [
                {
                    'id': str(r.id),
                    'runType': r.run_type,
                    'seed': r.seed,
                    'modelVersion': r.model_version,
                    'createdAt': r.created_at.isoformat(),
                }
                for r in qs[:20]
            ],
        })

    if not getattr(request.user, 'has_reviewer_privileges', request.user.is_staff):
        return Response({'error': 'Reviewer or admin privileges required to trigger benchmark runs.'}, status=status.HTTP_403_FORBIDDEN)

    run_type = str(request.data.get('runType') or 'all').strip()
    executed = {}
    env_info = {'pythonVersion': sys.version.split()[0], 'djangoEnv': 'dev' if settings.DEBUG else 'prod'}
    hw_info = {'platform': platform.platform(), 'cpuCount': os.cpu_count(), 'gpuAvailable': False}

    runners = {
        'adaptive': run_adaptive_intelligence_benchmark,
        'rag': run_phase5_rag_ablation,
        'safety': run_safety_benchmark,
        'performance': run_system_performance_benchmark,
    }
    targets = list(runners.keys()) if run_type == 'all' else ([run_type] if run_type in runners else [])
    if not targets:
        return Response({'error': 'Unsupported runType.'}, status=status.HTTP_400_BAD_REQUEST)

    for rt in targets:
        metrics = runners[rt]()
        run = BenchmarkRun.objects.create(
            run_type=rt,
            software_env=env_info,
            hardware_info=hw_info,
            metrics_payload=metrics,
            executed_by=request.user,
        )
        executed[rt] = {'id': str(run.id), 'metrics': metrics, 'createdAt': run.created_at.isoformat()}

    return Response({'executed': executed}, status=status.HTTP_201_CREATED)
