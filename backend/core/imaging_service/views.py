import hashlib
import logging
import math
import os
import uuid

from django.db.models import Case, IntegerField, Q, When
from django.utils import timezone
from django.utils.dateparse import parse_date
from django.views.decorators.csrf import csrf_protect
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, parser_classes, permission_classes
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from auth_service.authentication import CookieJWTAuthentication

from .context_validation import parse_assistance_context
from .knowledge_base import calculate
from .model.localization import generate_grad_cam
from .model.model_loader import ModelLoader
from .model.model_predict import predict_pneumonia
from .models import Analysis, AnalysisEvent, EvaluationCase, EvaluationDecision
from .nlp_symptoms import extract_symptoms, to_vitals_flags
from .quality_gate import evaluate_scan_quality
from .serializers import (
    AnalysisSerializer,
    ClinicianActionSerializer,
    EvaluationCaseSerializer,
    EvaluationDecisionSerializer,
)
from .workflow_serializers import ReviewQueueItemSerializer, WorkflowActionSerializer
from .vital_validation import VitalValidationError, validate_vitals
from .stt_deepgram import DeepgramTranscriber
from .stt_gemini import GeminiTranscriber
from .stt_whisper import WhisperTranscriber

logger = logging.getLogger(__name__)


def _image_hash(image_file):
    image_file.seek(0)
    digest = hashlib.sha256()
    for chunk in iter(lambda: image_file.read(1024 * 1024), b''):
        digest.update(chunk)
    image_file.seek(0)
    return digest.hexdigest()


def _image_metadata(image_file):
    return {
        'name': os.path.basename(getattr(image_file, 'name', 'uploaded-image'))[:255],
        'content_type': getattr(image_file, 'content_type', ''),
        'size': int(getattr(image_file, 'size', 0) or 0),
    }


def _record_analysis(request, image_file, context, quality, model_output, status_name, request_id, status_reason=''):
    model_name = model_output.get('modelName', '') if isinstance(model_output, dict) else ''
    model_version = model_output.get('modelVersion', '') if isinstance(model_output, dict) else ''
    image_model = model_output.get('analysis', {}).get('imageModel', {}) if isinstance(model_output, dict) else {}
    model_name = model_name or image_model.get('modelName', '')
    model_version = model_version or image_model.get('modelVersion', '')
    analysis = Analysis.objects.create(
        user=request.user,
        image_sha256=_image_hash(image_file),
        image_metadata=_image_metadata(image_file),
        model_name=model_name,
        model_version=model_version,
        assistance_context=context,
        quality_result=quality,
        model_output=model_output if isinstance(model_output, dict) else {},
        status=status_name,
        status_reason=status_reason,
        is_demo=False,
    )
    AnalysisEvent.objects.create(
        analysis=analysis,
        user=request.user,
        event_type='analysis_created',
        payload={'status': status_name, 'qualityStatus': quality.get('status')},
        request_id=request_id,
    )
    return analysis


def _quality_response(analysis, context, quality):
    return {
        'analysisId': str(analysis.id),
        'status': 'quality_failed' if quality['status'] == 'failed' else 'needs_review',
        'statusReason': analysis.status_reason,
        'isDemo': False,
        'assistanceContext': context,
        'qualityStatus': quality,
        'analysis': {'imageModel': {'predictions': []}, 'clinicalHeuristics': {'findings': []}},
        'predictions': [],
        'localization': {'status': 'unavailable', 'source': 'unknown'},
        'modelName': '',
        'modelVersion': '',
        'limitations': [
            'Inference was not run because technical image-quality checks did not pass.',
            'Technical quality checks are not a clinically validated quality model.',
        ],
        'humanReview': {'status': 'unreviewed', 'finalDecision': None},
        'audit': {'eventCount': analysis.events.count()},
        'evidence': {
            'status': 'unavailable',
            'citations': [],
            'message': 'Evidence retrieval is unavailable; no traceable external evidence provider returned citations.',
        },
    }


def _model_output_is_usable(model_output):
    if not isinstance(model_output, dict):
        return False
    score = model_output.get('rawScore')
    return (
        isinstance(model_output.get('label'), str)
        and isinstance(score, (int, float))
        and math.isfinite(float(score))
        and 0 <= float(score) <= 1
    )


_AUDIT_SECRET_KEY_FRAGMENTS = ('password', 'token', 'authorization', 'secret', 'cookie', 'image', 'audio')


def _safe_audit_value(value, depth=0):
    if depth > 3:
        return '[nested value omitted]'
    if isinstance(value, dict):
        safe = {}
        for key, nested in list(value.items())[:20]:
            key_text = str(key)
            if any(fragment in key_text.lower() for fragment in _AUDIT_SECRET_KEY_FRAGMENTS):
                continue
            safe[key_text[:100]] = _safe_audit_value(nested, depth + 1)
        return safe
    if isinstance(value, list):
        return [_safe_audit_value(item, depth + 1) for item in value[:20]]
    if isinstance(value, str):
        text = value[:2000]
        lowered = text.lower()
        if any(marker in lowered for marker in ('bearer ', 'password=', 'access_token=', 'refresh_token=')):
            return '[sensitive content omitted]'
        return text
    if value is None or isinstance(value, (bool, int, float)):
        return value
    return str(value)[:200]


def _review_audit_payload(data):
    allowed = ('reason', 'corrected_finding', 'final_decision')
    return {
        key: _safe_audit_value(data[key])
        for key in allowed
        if key in data
    }


def _record_indeterminate(request, image_file, context, quality, request_id, reason):
    analysis = _record_analysis(
        request,
        image_file,
        context,
        quality,
        {},
        'indeterminate',
        request_id,
        status_reason=reason,
    )
    AnalysisEvent.objects.create(
        analysis=analysis,
        user=request.user,
        event_type='analysis_error',
        payload={'message': 'Analysis indeterminate'},
        request_id=request_id,
    )
    return Response(_indeterminate_response(analysis, context, quality, reason), status=status.HTTP_200_OK)


def _indeterminate_response(analysis, context, quality, reason):
    return {
        'analysisId': str(analysis.id),
        'status': 'indeterminate',
        'statusReason': reason,
        'isDemo': False,
        'assistanceContext': context,
        'qualityStatus': quality,
        'analysis': {'imageModel': {'predictions': []}, 'clinicalHeuristics': {'findings': []}},
        'predictions': [],
        'localization': {'status': 'unavailable', 'source': 'unknown'},
        'modelName': '',
        'modelVersion': '',
        'limitations': [
            'The system could not provide a reliable analysis conclusion.',
            'Clinician review is required before any final decision.',
        ],
        'humanReview': {'status': 'unreviewed', 'finalDecision': None},
        'audit': {'eventCount': analysis.events.count()},
        'evidence': {
            'status': 'unavailable',
            'citations': [],
            'message': 'Evidence retrieval is unavailable; no traceable external evidence provider returned citations.',
        },
    }


def _invalid_vitals_response(error):
    return Response(
        {
            'status': 'invalid_input',
            'error': 'Vital signs failed validation.',
            'invalidFields': error.invalid_fields,
        },
        status=status.HTTP_400_BAD_REQUEST,
    )


def _heuristic_findings(result):
    return [
        {
            'label': label,
            'confidence': float(value),
            'calibrated': False,
            'scoreType': 'heuristic_score',
            'source': 'clinical_heuristic',
        }
        for label, value in result.items()
        if isinstance(value, (int, float))
    ]


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@parser_classes([MultiPartParser, FormParser])
@csrf_protect
def upload_scan(request):
    """Legacy image endpoint with the same quality, audit, and score boundary."""
    request_id = request.headers.get('X-Request-ID', str(uuid.uuid4()))
    context, context_error = parse_assistance_context(request.data)
    if context_error:
        return Response({'error': context_error}, status=status.HTTP_400_BAD_REQUEST)
    if 'image' not in request.FILES:
        return Response({'error': 'No image file provided'}, status=status.HTTP_400_BAD_REQUEST)
    image_file = request.FILES['image']
    try:
        age, params = validate_vitals(request.data)
    except VitalValidationError as exc:
        return _invalid_vitals_response(exc)
    quality = evaluate_scan_quality(image_file)
    if quality['status'] == 'failed':
        analysis = _record_analysis(request, image_file, context, quality, {}, 'quality_failed', request_id)
        return Response(_quality_response(analysis, context, quality), status=status.HTTP_200_OK)
    try:
        model_output = predict_pneumonia(image_file)
        if not _model_output_is_usable(model_output):
            return _record_indeterminate(
                request,
                image_file,
                context,
                quality,
                request_id,
                'The model returned an incomplete or invalid analysis result.',
            )
        localization = generate_grad_cam(image_file, ModelLoader.get_instance().get_model())
        heuristic = calculate(has_pneumonia=False, **params)
        response_analysis = {
            'imageModel': {'predictions': [model_output]},
            'clinicalHeuristics': {'findings': _heuristic_findings(heuristic)},
        }
        status_name = 'complete' if quality['status'] == 'passed' else 'needs_review'
        analysis = _record_analysis(
            request,
            image_file,
            context,
            quality,
            {
                'analysis': response_analysis,
                'modelName': model_output['modelName'],
                'modelVersion': model_output['modelVersion'],
                'localization': localization,
                'age': age,
            },
            status_name,
            request_id,
        )
        if quality['status'] == 'needs_review':
            AnalysisEvent.objects.create(
                analysis=analysis,
                user=request.user,
                event_type='quality_warning',
                payload={'reasons': quality['reasons']},
                request_id=request_id,
            )
        return Response({
            'analysisId': str(analysis.id),
            'status': status_name,
            'statusReason': analysis.status_reason,
            'isDemo': False,
            'assistanceContext': context,
            'qualityStatus': quality,
            'predictions': [{
                'label': model_output['label'],
                'confidence': model_output['rawScore'],
                'scoreType': model_output['scoreType'],
                'calibrated': False,
                'source': 'image_model',
            }],
            'analysis': response_analysis,
            'modelName': model_output['modelName'],
            'modelVersion': model_output['modelVersion'],
            'localization': localization,
            'limitations': [
                'Scores are not calibrated probabilities.',
                'Technical quality checks are not clinical validation.',
                *([] if localization.get('status') == 'available' else ['Model-derived localization is unavailable.']),
            ],
            'age': age,
            'humanReview': {'status': analysis.human_review_status, 'finalDecision': analysis.final_decision},
            'audit': {'eventCount': analysis.events.count()},
            'evidence': {
                'status': 'unavailable',
                'citations': [],
                'message': 'Evidence retrieval is unavailable; no traceable external evidence provider returned citations.',
            },
        }, status=status.HTTP_200_OK)
    except (ValueError, TypeError) as exc:
        return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except Exception:
        logger.exception('Legacy image analysis failed')
        try:
            analysis = _record_analysis(request, image_file, context, quality, {}, 'unavailable', request_id)
            AnalysisEvent.objects.create(
                analysis=analysis,
                user=request.user,
                event_type='analysis_error',
                payload={'message': 'Inference unavailable'},
                request_id=request_id,
            )
            return Response({'analysisId': str(analysis.id), 'status': 'unavailable', 'error': 'Analysis unavailable.'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        except Exception:
            return Response({'status': 'unavailable', 'error': 'Analysis unavailable.'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@parser_classes([MultiPartParser, FormParser])
@csrf_protect
def transcribe_symptoms(request):
    """Transcribe a short voice note and extract symptom keywords."""
    try:
        if 'audio' not in request.FILES:
            return Response({'error': 'No audio file provided'}, status=status.HTTP_400_BAD_REQUEST)
        audio_file = request.FILES['audio']
        provider = os.getenv('STT_PROVIDER', 'whisper').lower()
        providers = {'whisper': WhisperTranscriber, 'gemini': GeminiTranscriber, 'deepgram': DeepgramTranscriber}
        if provider not in providers:
            return Response({'error': f'Unknown STT provider: {provider}'}, status=status.HTTP_400_BAD_REQUEST)
        transcriber = providers[provider]()
        if not transcriber.is_configured():
            return Response({'error': 'Speech-to-text not configured on server'}, status=status.HTTP_501_NOT_IMPLEMENTED)
        audio_file.seek(0)
        transcript = transcriber.transcribe_file(audio_file.name, audio_file.read(), request.data.get('language'))
        return Response({'transcript': transcript, 'symptoms': extract_symptoms(transcript)}, status=status.HTTP_200_OK)
    except Exception:
        logger.exception('Speech-to-text request failed')
        return Response({'error': 'Speech-to-text unavailable.'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@parser_classes([MultiPartParser, FormParser, JSONParser])
@csrf_protect
def multimodal_diagnosis(request):
    """Run quality-gated image analysis and persist the audit record."""
    request_id = request.headers.get('X-Request-ID', str(uuid.uuid4()))
    context, context_error = parse_assistance_context(request.data)
    if context_error:
        return Response({'error': context_error}, status=status.HTTP_400_BAD_REQUEST)
    if 'image' not in request.FILES:
        return Response({'error': 'No image file provided'}, status=status.HTTP_400_BAD_REQUEST)

    image_file = request.FILES['image']
    transcript = request.data.get('transcript', '')
    extracted = extract_symptoms(transcript) if transcript else {}
    flags = to_vitals_flags(extracted)
    try:
        age, params = validate_vitals(request.data, flags)
    except VitalValidationError as exc:
        return _invalid_vitals_response(exc)
    quality = evaluate_scan_quality(image_file)
    if quality['status'] == 'failed':
        analysis = _record_analysis(request, image_file, context, quality, {}, 'quality_failed', request_id)
        return Response(_quality_response(analysis, context, quality), status=status.HTTP_200_OK)

    try:
        model_output = predict_pneumonia(image_file)
        if not _model_output_is_usable(model_output):
            return _record_indeterminate(
                request,
                image_file,
                context,
                quality,
                request_id,
                'The model returned an incomplete or invalid analysis result.',
            )
        localization = generate_grad_cam(image_file, ModelLoader.get_instance().get_model())
        heuristic = calculate(has_pneumonia=False, **params)
        quality_status = 'complete' if quality['status'] == 'passed' else 'needs_review'
        response_analysis = {
            'imageModel': {
                'predictions': [model_output],
                'modelName': model_output['modelName'],
                'modelVersion': model_output['modelVersion'],
                'scoreType': model_output['scoreType'],
            },
            'clinicalHeuristics': {
                'findings': _heuristic_findings(heuristic),
                'scoreType': 'heuristic_score',
                'calibrated': False,
            },
        }
        model_output_for_audit = {
            'analysis': response_analysis,
            'age': age,
            'derivedSymptoms': extracted,
            'localization': localization,
        }
        analysis = _record_analysis(request, image_file, context, quality, model_output_for_audit, quality_status, request_id)
        if quality['status'] == 'needs_review':
            AnalysisEvent.objects.create(
                analysis=analysis,
                user=request.user,
                event_type='quality_warning',
                payload={'reasons': quality['reasons']},
                request_id=request_id,
            )
        return Response({
            'analysisId': str(analysis.id),
            'status': quality_status,
            'isDemo': False,
            'assistanceContext': context,
            'qualityStatus': quality,
            'analysis': response_analysis,
            'predictions': [{
                'label': model_output['label'],
                'confidence': model_output['rawScore'],
                'scoreType': model_output['scoreType'],
                'calibrated': False,
                'source': 'image_model',
            }],
            'age': age,
            'derivedSymptoms': extracted,
            'imaging': {'pneumoniaPositive': model_output['hasPneumonia']},
            'localization': localization,
            'modelName': model_output['modelName'],
            'modelVersion': model_output['modelVersion'],
            'limitations': [
                'The image-model score is uncalibrated.',
                'Clinical heuristic findings are not validated probabilities.',
                *([] if localization.get('status') == 'available' else ['Model-derived localization is unavailable.']),
                'Technical quality checks are not clinical quality validation.',
            ],
            'humanReview': {'status': analysis.human_review_status, 'finalDecision': analysis.final_decision},
            'audit': {'eventCount': analysis.events.count()},
            'evidence': {
                'status': 'unavailable',
                'citations': [],
                'message': 'Evidence retrieval is unavailable; no traceable external evidence provider returned citations.',
            },
        }, status=status.HTTP_200_OK)
    except (ValueError, TypeError) as exc:
        return Response({'status': 'error', 'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except Exception:
        logger.exception('Multimodal image analysis failed')
        try:
            analysis = _record_analysis(request, image_file, context, quality, {'error': 'Inference unavailable'}, 'unavailable', request_id)
            AnalysisEvent.objects.create(analysis=analysis, user=request.user, event_type='analysis_error', payload={'message': 'Inference unavailable'}, request_id=request_id)
            return Response({'analysisId': str(analysis.id), 'status': 'unavailable', 'error': 'Analysis unavailable.'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        except Exception:
            return Response({'status': 'unavailable', 'error': 'Analysis unavailable.'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)


@api_view(['GET'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def analysis_detail(request, analysis_id):
    try:
        analysis = _workflow_queryset(request.user).get(id=analysis_id)
    except Analysis.DoesNotExist:
        return Response({'error': 'Analysis not found'}, status=status.HTTP_404_NOT_FOUND)
    return Response(AnalysisSerializer(analysis).data, status=status.HTTP_200_OK)


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@csrf_protect
def analysis_action(request, analysis_id):
    try:
        analysis = _workflow_queryset(request.user).get(id=analysis_id)
    except Analysis.DoesNotExist:
        return Response({'error': 'Analysis not found'}, status=status.HTTP_404_NOT_FOUND)

    serializer = ClinicianActionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    action = data['action']
    if analysis.human_review_status == 'finalized':
        return Response(
            {'error': 'Finalized analyses cannot be changed.'},
            status=status.HTTP_409_CONFLICT,
        )
    if action == 'quality_override' and analysis.status != 'needs_review':
        return Response(
            {'error': 'A quality override is only available for an analysis marked needs_review.'},
            status=status.HTTP_409_CONFLICT,
        )

    review_status = 'quality_overridden' if action == 'quality_override' else action
    if action == 'quality_override':
        analysis.status = 'complete'
    elif action == 'finalize':
        review_status = 'finalized'
        analysis.status = 'finalized'
        analysis.final_decision = data['final_decision']
        analysis.completed_at = analysis.completed_at or timezone.now()
        if analysis.assignment_status in {'assigned', 'in_progress'}:
            analysis.assignment_status = 'completed'
    analysis.human_review_status = review_status
    update_fields = ['status', 'human_review_status', 'final_decision', 'completed_at']
    if action == 'finalize' and analysis.assignment_status == 'completed':
        update_fields.append('assignment_status')
    analysis.save(update_fields=update_fields)
    AnalysisEvent.objects.create(
        analysis=analysis,
        user=request.user,
        event_type=action,
        payload=_review_audit_payload(data),
        request_id=request.headers.get('X-Request-ID', str(uuid.uuid4())),
    )
    return Response(AnalysisSerializer(analysis).data, status=status.HTTP_200_OK)


def _workflow_queryset(user):
    queryset = Analysis.objects.select_related('user', 'assigned_to').prefetch_related('events')
    if user.is_staff:
        return queryset
    return queryset.filter(Q(user=user) | Q(assigned_to=user)).distinct()


def _parse_queue_date(value, field_name):
    if not value:
        return None, None
    parsed = parse_date(value)
    if parsed is None:
        return None, Response(
            {'error': f'{field_name} must be an ISO date (YYYY-MM-DD).'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    return parsed, None


def _workflow_audit_payload(analysis, changed_fields):
    payload = {
        'updatedFields': sorted(changed_fields),
        'assignmentStatus': analysis.assignment_status,
        'priority': analysis.priority,
        'followUpRequired': analysis.follow_up_required,
        'reviewAgreement': analysis.review_agreement,
        'hasReviewRationale': bool(analysis.review_rationale),
        'hasCorrectionReason': bool(analysis.correction_reason),
    }
    if analysis.assigned_to_id is not None:
        payload['assignedToId'] = str(analysis.assigned_to_id)
    return payload


@api_view(['GET'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def review_queue(request):
    """Return the authenticated clinician's review queue without raw model output."""
    queryset = _workflow_queryset(request.user)
    params = request.query_params

    statuses = [value for value in params.get('status', '').split(',') if value]
    if statuses:
        allowed = {choice[0] for choice in Analysis.STATUS_CHOICES}
        invalid = sorted(set(statuses) - allowed)
        if invalid:
            return Response({'error': 'Unsupported status filter.', 'invalidValues': invalid}, status=status.HTTP_400_BAD_REQUEST)
        queryset = queryset.filter(status__in=statuses)

    filter_choices = {
        'priority': {'routine', 'urgent', 'stat'},
        'assignment_status': {'unassigned', 'assigned', 'in_progress', 'completed'},
    }
    for parameter, field in (
        ('priority', 'priority'),
        ('assignment_status', 'assignment_status'),
    ):
        value = params.get(parameter)
        if value:
            if value not in filter_choices[parameter]:
                return Response({'error': f'Unsupported {parameter} filter.'}, status=status.HTTP_400_BAD_REQUEST)
            queryset = queryset.filter(**{field: value})

    for parameter, field in (
        ('urgency', 'assistance_context__urgency'),
        ('clinical_setting', 'assistance_context__clinicalSetting'),
        ('quality_status', 'quality_result__status'),
    ):
        value = params.get(parameter)
        if value:
            queryset = queryset.filter(**{field: value})

    assigned_to = params.get('assigned_to')
    if assigned_to == 'unassigned':
        queryset = queryset.filter(assigned_to__isnull=True)
    elif assigned_to:
        queryset = queryset.filter(assigned_to__username=assigned_to)

    for parameter, field in (
        ('created_from', 'created_at__date__gte'),
        ('created_to', 'created_at__date__lte'),
        ('due_from', 'due_at__date__gte'),
        ('due_to', 'due_at__date__lte'),
    ):
        parsed, error_response = _parse_queue_date(params.get(parameter), parameter)
        if error_response:
            return error_response
        if parsed:
            queryset = queryset.filter(**{field: parsed})

    try:
        limit = min(max(int(params.get('limit', 100)), 1), 100)
        offset = max(int(params.get('offset', 0)), 0)
    except (TypeError, ValueError):
        return Response({'error': 'limit and offset must be integers.'}, status=status.HTTP_400_BAD_REQUEST)

    total = queryset.count()
    priority_order = Case(
        When(priority='stat', then=3),
        When(priority='urgent', then=2),
        default=1,
        output_field=IntegerField(),
    )
    items = queryset.annotate(priority_order=priority_order).order_by('-priority_order', '-created_at')[offset:offset + limit]
    return Response({
        'count': total,
        'limit': limit,
        'offset': offset,
        'results': ReviewQueueItemSerializer(items, many=True).data,
    }, status=status.HTTP_200_OK)


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@csrf_protect
def review_workflow_action(request, analysis_id):
    """Persist assignment or structured review notes without changing inference."""
    try:
        analysis = _workflow_queryset(request.user).get(id=analysis_id)
    except Analysis.DoesNotExist:
        return Response({'error': 'Analysis not found'}, status=status.HTTP_404_NOT_FOUND)

    serializer = WorkflowActionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    if analysis.human_review_status == 'finalized':
        return Response({'error': 'Finalized analyses cannot be changed.'}, status=status.HTTP_409_CONFLICT)

    changed_fields = []
    if data['action'] == 'assign':
        if not request.user.is_staff and analysis.user_id != request.user.id:
            return Response({'error': 'Only the case owner or staff can change assignment.'}, status=status.HTTP_403_FORBIDDEN)
        assignment_fields = ('assigned_to', 'assigned_department', 'priority', 'due_at', 'assignment_status')
        for field in assignment_fields:
            if field in data:
                setattr(analysis, field, data[field])
                changed_fields.append(field)
        if analysis.assignment_status in {'assigned', 'in_progress'} and analysis.assigned_to_id is None:
            return Response(
                {'error': 'A user is required for assigned or in-progress work.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        analysis.save(update_fields=tuple(changed_fields))
        event_type = 'assignment_updated'
    else:
        note_fields = ('review_rationale', 'review_agreement', 'correction_reason', 'follow_up_required')
        for field in note_fields:
            if field in data:
                setattr(analysis, field, data[field])
                changed_fields.append(field)
        analysis.save(update_fields=tuple(changed_fields))
        event_type = 'review_notes_updated'

    AnalysisEvent.objects.create(
        analysis=analysis,
        user=request.user,
        event_type=event_type,
        payload=_workflow_audit_payload(analysis, changed_fields),
        request_id=request.headers.get('X-Request-ID', str(uuid.uuid4())),
    )
    return Response(AnalysisSerializer(analysis).data, status=status.HTTP_200_OK)
