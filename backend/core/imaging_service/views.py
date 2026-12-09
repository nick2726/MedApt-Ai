import hashlib
import logging
import math
import os
import re
import uuid

from django.conf import settings
from django.db.models import Case, IntegerField, Q, When
from django.utils import timezone
from django.utils.dateparse import parse_date
from django.views.decorators.csrf import csrf_protect
from rest_framework import status
from rest_framework.decorators import (
    api_view,
    authentication_classes,
    parser_classes,
    permission_classes,
    throttle_classes,
)
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from auth_service.authentication import CookieJWTAuthentication
from .context_validation import parse_assistance_context
from .copilot import run_bounded_case_orchestration
from .guardrails import redact_phi
from .model.localization import generate_grad_cam
from .model.model_loader import ModelLoader
from .model.model_predict import predict_pneumonia
from .models import Analysis, AnalysisEvent, CuratedFeedbackRecord, DisagreementRecord
from .nlp_symptoms import extract_symptoms, to_vitals_flags
from .pipeline import UnifiedInferencePipeline
from .serializers import AnalysisSerializer, ClinicianActionSerializer, DisagreementRecordSerializer
from .stt_deepgram import DeepgramTranscriber
from .stt_gemini import GeminiTranscriber
from .stt_whisper import WhisperTranscriber
from .vital_validation import VitalValidationError, validate_vitals
from .workflow_serializers import ReviewQueueItemSerializer, WorkflowActionSerializer

_DEFAULT_PREDICT_PNEUMONIA = predict_pneumonia

logger = logging.getLogger(__name__)

_SAFE_LANGUAGE_PATTERN = re.compile(r'^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,4})?$')
_AUDIT_SECRET_KEY_FRAGMENTS = ('password', 'token', 'authorization', 'secret', 'cookie', 'image', 'audio')
_UNAVAILABLE_EVIDENCE = {
    'status': 'unavailable',
    'citations': [],
    'message': 'Evidence retrieval is unavailable; no traceable external evidence provider returned citations.',
}


def _request_id(request) -> str:
    return getattr(request, 'request_id', None) or request.headers.get('X-Request-ID', str(uuid.uuid4()))


def _image_hash(image_file) -> str:
    image_file.seek(0)
    digest = hashlib.sha256()
    for chunk in iter(lambda: image_file.read(1024 * 1024), b''):
        digest.update(chunk)
    image_file.seek(0)
    return digest.hexdigest()


def _image_metadata(image_file, quality=None) -> dict:
    # Deliberately omit original filenames to avoid persisting patient names or MRNs.
    metrics = quality.get('metrics', {}) if isinstance(quality, dict) else {}
    return {
        'content_type': str(getattr(image_file, 'content_type', '') or '')[:100],
        'size': int(getattr(image_file, 'size', 0) or 0),
        'format': str(metrics.get('format', '') or '')[:16],
    }


def _is_supported_audio_payload(payload: bytes) -> bool:
    if len(payload) < 12:
        return False
    if payload.startswith(b'\x1a\x45\xdf\xa3'):  # WebM / Matroska
        return True
    if payload.startswith(b'RIFF') and payload[8:12] == b'WAVE':  # WAV
        return True
    if payload.startswith(b'ID3') or payload[:2] in {b'\xff\xfb', b'\xff\xf3', b'\xff\xf2'}:  # MP3
        return True
    if payload[4:8] == b'ftyp':  # M4A / MP4 audio
        return True
    if payload.startswith(b'OggS'):  # OGG
        return True
    return False


def _record_analysis(request, image_file, context, quality, model_output, status_name, request_id, status_reason=''):
    model_name = model_output.get('modelName', '') if isinstance(model_output, dict) else ''
    model_version = model_output.get('modelVersion', '') if isinstance(model_output, dict) else ''
    image_model = model_output.get('analysis', {}).get('imageModel', {}) if isinstance(model_output, dict) else {}
    model_name = model_name or image_model.get('modelName', '')
    model_version = model_version or image_model.get('modelVersion', '')
    analysis = Analysis.objects.create(
        user=request.user,
        image_sha256=_image_hash(image_file),
        image_metadata=_image_metadata(image_file, quality),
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


def _quality_response(analysis, context, quality, pipeline_result=None):
    extra = pipeline_result or {}
    return {
        'analysisId': str(analysis.id),
        'timestamp': extra.get('timestamp', timezone.now().isoformat()),
        'status': 'quality_failed' if quality['status'] == 'failed' else 'needs_review',
        'statusReason': analysis.status_reason,
        'isDemo': False,
        'supportedInputStatus': extra.get('supportedInputStatus', 'unsupported'),
        'assistanceContext': context,
        'qualityStatus': quality,
        'analysis': {'imageModel': {'predictions': []}, 'clinicalHeuristics': {'findings': []}},
        'predictions': [],
        'rawScore': None,
        'calibration': extra.get('calibration'),
        'uncertainty': extra.get('uncertainty'),
        'abstention': extra.get('abstention'),
        'localization': {'status': 'unavailable', 'source': 'unknown'},
        'modelId': extra.get('spec').model_id if extra.get('spec') else '',
        'modelName': '',
        'modelVersion': '',
        'preprocessingVersion': extra.get('spec').preprocessing_version if extra.get('spec') else '',
        'inferenceLatencyMs': extra.get('totalLatencyMs'),
        'stageTimingsMs': extra.get('timingsMs', {}),
        'limitations': [
            'Inference was not run because technical image-quality or domain checks did not pass.',
            'Technical quality checks are not a clinically validated quality model.',
        ],
        'humanReview': {'status': 'unreviewed', 'finalDecision': None, 'required': True},
        'audit': {'eventCount': analysis.events.count()},
        'evidence': dict(_UNAVAILABLE_EVIDENCE),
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
        'evidence': dict(_UNAVAILABLE_EVIDENCE),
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


def _run_imaging_pipeline(request, *, include_transcript: bool):
    """Shared quality-gated, uncertainty-aware inference and audit persistence pipeline."""
    request_id = _request_id(request)
    context, context_error = parse_assistance_context(request.data)
    if context_error:
        return Response({'error': context_error}, status=status.HTTP_400_BAD_REQUEST)
    if 'image' not in request.FILES:
        return Response({'error': 'No image file provided'}, status=status.HTTP_400_BAD_REQUEST)

    image_file = request.FILES['image']
    extracted = {}
    flags = None
    if include_transcript:
        transcript = request.data.get('transcript', '')
        if not isinstance(transcript, str):
            return Response({'error': 'transcript must be a string'}, status=status.HTTP_400_BAD_REQUEST)
        extracted = extract_symptoms(transcript) if transcript else {}
        flags = to_vitals_flags(extracted)

    try:
        age, params = validate_vitals(request.data, flags)
    except VitalValidationError as exc:
        return _invalid_vitals_response(exc)

    try:
        predict_override = predict_pneumonia if predict_pneumonia is not _DEFAULT_PREDICT_PNEUMONIA else None
        pipeline_result = UnifiedInferencePipeline.run(
            image_file=image_file,
            vitals_params=params,
            age=age,
            predict_override=predict_override,
            grad_cam_fn=generate_grad_cam,
            loader_instance=ModelLoader.get_instance(),
        )
        quality = pipeline_result['quality']
        outcome = pipeline_result['outcome']
        spec = pipeline_result['spec']

        if outcome == 'quality_failed':
            reason = '; '.join(quality.get('reasons') or [quality.get('message', 'Quality checks failed')])[:255]
            analysis = _record_analysis(
                request,
                image_file,
                context,
                quality,
                {'abstention': pipeline_result['abstention'], 'timingsMs': pipeline_result['timingsMs']},
                'quality_failed',
                request_id,
                status_reason=reason,
            )
            return Response(_quality_response(analysis, context, quality, pipeline_result), status=status.HTTP_200_OK)

        model_output = pipeline_result['modelOutput']
        if model_output is None:
            return _record_indeterminate(
                request,
                image_file,
                context,
                quality,
                request_id,
                'The model returned an incomplete or invalid analysis result.',
            )

        localization = pipeline_result['localization']
        heuristics = pipeline_result['heuristics']
        calibration = pipeline_result['calibration']
        uncertainty = pipeline_result['uncertainty']
        abstention = pipeline_result['abstention']
        is_abstained_uncertain = bool(abstention.get('abstained'))

        response_analysis = {
            'imageModel': {
                'predictions': [] if is_abstained_uncertain else [model_output],
                'modelId': spec.model_id,
                'modelName': model_output['modelName'],
                'modelVersion': model_output['modelVersion'],
                'scoreType': model_output['scoreType'],
            },
            'clinicalHeuristics': {
                'findings': heuristics,
                'scoreType': 'heuristic_score',
                'calibrated': False,
            },
        }
        status_reason = (
            '; '.join(abstention.get('reasons') or ['Prediction withheld due to high uncertainty.'])[:255]
            if is_abstained_uncertain
            else ''
        )
        model_output_for_audit = {
            'analysis': response_analysis,
            'modelId': spec.model_id,
            'modelName': model_output['modelName'],
            'modelVersion': model_output['modelVersion'],
            'preprocessingVersion': spec.preprocessing_version,
            'rawScore': float(model_output['rawScore']),
            'calibration': calibration,
            'uncertainty': uncertainty,
            'abstention': abstention,
            'age': age,
            'localization': localization,
            'timingsMs': pipeline_result['timingsMs'],
            'totalLatencyMs': pipeline_result['totalLatencyMs'],
            **({'derivedSymptoms': extracted} if include_transcript else {}),
        }
        analysis = _record_analysis(
            request,
            image_file,
            context,
            quality,
            model_output_for_audit,
            outcome,
            request_id,
            status_reason=status_reason,
        )
        if quality['status'] == 'needs_review':
            AnalysisEvent.objects.create(
                analysis=analysis,
                user=request.user,
                event_type='quality_warning',
                payload={'reasons': quality['reasons']},
                request_id=request_id,
            )

        payload = {
            'analysisId': str(analysis.id),
            'timestamp': pipeline_result['timestamp'],
            'status': outcome,
            'statusReason': analysis.status_reason,
            'isDemo': False,
            'supportedInputStatus': pipeline_result['supportedInputStatus'],
            'assistanceContext': context,
            'qualityStatus': quality,
            'analysis': response_analysis,
            'predictions': [] if is_abstained_uncertain else [{
                'label': model_output['label'],
                'confidence': model_output['rawScore'],
                'scoreType': model_output['scoreType'],
                'calibrated': calibration['status'] == 'calibrated',
                'calibratedProbability': calibration['calibratedProbability'],
                'source': 'image_model',
            }],
            'rawScore': float(model_output['rawScore']),
            'calibration': calibration,
            'uncertainty': uncertainty,
            'abstention': abstention,
            'age': age,
            'localization': localization,
            'modelId': spec.model_id,
            'modelName': model_output['modelName'],
            'modelVersion': model_output['modelVersion'],
            'preprocessingVersion': spec.preprocessing_version,
            'inferenceLatencyMs': pipeline_result['totalLatencyMs'],
            'stageTimingsMs': pipeline_result['timingsMs'],
            'limitations': [
                *list(spec.limitations),
                *([] if localization.get('status') == 'available' else ['Model-derived localization is unavailable.']),
            ],
            'humanReview': {
                'status': analysis.human_review_status,
                'finalDecision': analysis.final_decision,
                'required': abstention.get('humanReviewRequired', True),
            },
            'audit': {'eventCount': analysis.events.count()},
            'evidence': dict(_UNAVAILABLE_EVIDENCE),
        }
        try:
            orchestrated = run_bounded_case_orchestration(
                analysis=analysis,
                user=request.user,
                context=context,
                record_events=False,
            )
            payload['evidence'] = orchestrated['evidence']
            payload['adaptivePolicy'] = orchestrated['policy']
            payload['explanation'] = orchestrated['explanation']
            payload['guardrails'] = orchestrated['guardrails']
        except Exception:
            logger.exception('Phase 3 context-policy orchestration fallback')
        if include_transcript:
            payload['derivedSymptoms'] = extracted
            payload['imaging'] = {'pneumoniaPositive': None if is_abstained_uncertain else model_output['hasPneumonia']}
        return Response(payload, status=status.HTTP_200_OK)
    except (ValueError, TypeError) as exc:
        return Response({'status': 'error', 'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except Exception:
        logger.exception('Image analysis failed')
        try:
            fallback_quality = {'status': 'not_evaluated', 'reasons': ['Inference error']}
            analysis = _record_analysis(
                request,
                image_file,
                context,
                fallback_quality,
                {'error': 'Inference unavailable'},
                'unavailable',
                request_id,
            )
            AnalysisEvent.objects.create(
                analysis=analysis,
                user=request.user,
                event_type='analysis_error',
                payload={'message': 'Inference unavailable'},
                request_id=request_id,
            )
            return Response(
                {'analysisId': str(analysis.id), 'status': 'unavailable', 'error': 'Analysis unavailable.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except Exception:
            return Response({'status': 'unavailable', 'error': 'Analysis unavailable.'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@throttle_classes([ScopedRateThrottle])
@parser_classes([MultiPartParser, FormParser])
@csrf_protect
def upload_scan(request):
    """Legacy image endpoint with the same quality, audit, and score boundary."""
    return _run_imaging_pipeline(request, include_transcript=False)


upload_scan.cls.throttle_scope = 'inference'


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@throttle_classes([ScopedRateThrottle])
@parser_classes([MultiPartParser, FormParser])
@csrf_protect
def transcribe_symptoms(request):
    """Transcribe a short voice note and extract symptom keywords."""
    if 'audio' not in request.FILES:
        return Response({'error': 'No audio file provided'}, status=status.HTTP_400_BAD_REQUEST)
    audio_file = request.FILES['audio']
    max_audio_bytes = getattr(settings, 'XRAY_MAX_AUDIO_BYTES', 10 * 1024 * 1024)
    declared_size = int(getattr(audio_file, 'size', 0) or 0)
    if declared_size > max_audio_bytes:
        return Response(
            {'error': f'Audio upload exceeds the {max_audio_bytes} byte limit.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    audio_file.seek(0)
    payload = audio_file.read(max_audio_bytes + 1)
    audio_file.seek(0)
    if len(payload) > max_audio_bytes:
        return Response(
            {'error': f'Audio upload exceeds the {max_audio_bytes} byte limit.'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if not _is_supported_audio_payload(payload):
        return Response(
            {'error': 'Unsupported or invalid audio file content.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    language = request.data.get('language')
    if language is not None:
        language = str(language).strip()
        if language and not _SAFE_LANGUAGE_PATTERN.match(language):
            return Response({'error': 'Invalid language code format.'}, status=status.HTTP_400_BAD_REQUEST)
        if not language:
            language = None

    try:
        provider = os.getenv('STT_PROVIDER', 'whisper').lower()
        providers = {'whisper': WhisperTranscriber, 'gemini': GeminiTranscriber, 'deepgram': DeepgramTranscriber}
        if provider not in providers:
            return Response({'error': f'Unknown STT provider: {provider}'}, status=status.HTTP_400_BAD_REQUEST)
        transcriber = providers[provider]()
        if not transcriber.is_configured():
            return Response({'error': 'Speech-to-text not configured on server'}, status=status.HTTP_501_NOT_IMPLEMENTED)
        transcript = transcriber.transcribe_file(audio_file.name or 'symptoms.webm', payload, language)
        return Response({'transcript': transcript, 'symptoms': extract_symptoms(transcript)}, status=status.HTTP_200_OK)
    except Exception:
        logger.exception('Speech-to-text request failed')
        return Response({'error': 'Speech-to-text unavailable.'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)


transcribe_symptoms.cls.throttle_scope = 'stt'


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@throttle_classes([ScopedRateThrottle])
@parser_classes([MultiPartParser, FormParser, JSONParser])
@csrf_protect
def multimodal_diagnosis(request):
    """Run quality-gated image analysis and persist the audit record."""
    return _run_imaging_pipeline(request, include_transcript=True)


multimodal_diagnosis.cls.throttle_scope = 'inference'


@api_view(['GET'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def analysis_detail(request, analysis_id):
    try:
        analysis = _workflow_queryset(request.user).get(id=analysis_id)
    except Analysis.DoesNotExist:
        return Response({'error': 'Analysis not found'}, status=status.HTTP_404_NOT_FOUND)
    data = dict(AnalysisSerializer(analysis).data)
    context = analysis.assistance_context if isinstance(analysis.assistance_context, dict) else {}
    try:
        orchestrated = run_bounded_case_orchestration(
            analysis=analysis,
            user=request.user,
            context=context,
            record_events=False,
        )
        data['evidence'] = orchestrated['evidence']
        data['adaptivePolicy'] = orchestrated['policy']
        data['explanation'] = orchestrated['explanation']
        data['guardrails'] = orchestrated['guardrails']
    except Exception:
        logger.exception('Phase 3 enrichment unavailable on analysis_detail')
    data['disagreementRecords'] = DisagreementRecordSerializer(
        analysis.disagreement_records.select_related('clinician').order_by('version', 'created_at'),
        many=True,
    ).data
    return Response(data, status=status.HTTP_200_OK)


@api_view(['GET'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def analysis_audit_verify(request, analysis_id):
    try:
        analysis = _workflow_queryset(request.user).get(id=analysis_id)
    except Analysis.DoesNotExist:
        return Response({'error': 'Analysis not found'}, status=status.HTTP_404_NOT_FOUND)
    return Response({
        'analysisId': str(analysis.id),
        'integrity': AnalysisEvent.verify_chain(analysis.id),
    }, status=status.HTTP_200_OK)


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@throttle_classes([ScopedRateThrottle])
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

    action_to_review_state = {
        'quality_override': 'quality_overridden',
        'start_review': 'under_review',
        'question': 'question',
        'accept': 'accepted',
        'correct': 'corrected',
        'reject': 'rejected',
        'request_additional_review': 'additional_review_requested',
        'mark_reviewed': 'reviewed',
        'finalize': 'finalized',
    }
    allowed_source_states = {
        'quality_override': {'unreviewed', 'pending_review', 'under_review', 'question', 'additional_review_requested'},
        'start_review': {'unreviewed', 'pending_review', 'question', 'additional_review_requested', 'under_review'},
        'question': {'unreviewed', 'pending_review', 'under_review', 'quality_overridden', 'additional_review_requested', 'question'},
        'accept': {'unreviewed', 'pending_review', 'under_review', 'quality_overridden', 'additional_review_requested', 'question'},
        'correct': {'unreviewed', 'pending_review', 'under_review', 'quality_overridden', 'additional_review_requested', 'question'},
        'reject': {'unreviewed', 'pending_review', 'under_review', 'quality_overridden', 'additional_review_requested', 'question'},
        'request_additional_review': {'unreviewed', 'pending_review', 'under_review', 'accepted', 'corrected', 'rejected', 'question'},
        'mark_reviewed': {'under_review', 'accepted', 'corrected', 'rejected', 'additional_review_requested'},
        'finalize': {'unreviewed', 'pending_review', 'under_review', 'accepted', 'corrected', 'rejected', 'reviewed', 'quality_overridden', 'additional_review_requested', 'question'},
    }
    if analysis.human_review_status not in allowed_source_states.get(action, set()):
        return Response(
            {
                'error': f'Invalid review transition: cannot perform "{action}" from state "{analysis.human_review_status}".',
            },
            status=status.HTTP_409_CONFLICT,
        )
    action_to_event_type = {
        'start_review': 'review_state_changed',
        'request_additional_review': 'additional_review_requested',
        'mark_reviewed': 'review_state_changed',
    }

    review_status = action_to_review_state.get(action, action)
    update_fields = ['status', 'human_review_status', 'final_decision', 'completed_at']
    if action == 'quality_override':
        analysis.status = 'complete'
    elif action == 'start_review' and analysis.assignment_status in {'unassigned', 'assigned'}:
        analysis.assignment_status = 'in_progress'
        update_fields.append('assignment_status')
    elif action == 'accept':
        analysis.review_agreement = 'agree'
        update_fields.append('review_agreement')
    elif action in {'correct', 'reject'}:
        analysis.review_agreement = 'disagree'
        analysis.correction_reason = str(data.get('reason') or '')
        update_fields.extend(['review_agreement', 'correction_reason'])
    elif action == 'finalize':
        analysis.status = 'finalized'
        analysis.final_decision = data['final_decision']
        analysis.completed_at = analysis.completed_at or timezone.now()
        if analysis.assignment_status in {'assigned', 'in_progress'}:
            analysis.assignment_status = 'completed'
            update_fields.append('assignment_status')
    analysis.human_review_status = review_status
    analysis.save(update_fields=update_fields)

    if action in {'correct', 'reject'}:
        mo = analysis.model_output if isinstance(analysis.model_output, dict) else {}
        label_val = (
            data.get('corrected_finding', {}).get('label')
            if isinstance(data.get('corrected_finding'), dict)
            else data.get('reason', action)
        )
        DisagreementRecord.objects.create(
            analysis=analysis,
            clinician=request.user,
            version=analysis.disagreement_records.count() + 1,
            original_model_snapshot={
                'rawScore': mo.get('rawScore'),
                'predictions': mo.get('analysis', {}).get('imageModel', {}).get('predictions', []) if isinstance(mo.get('analysis'), dict) else [],
                'uncertainty': mo.get('uncertainty'),
                'abstention': mo.get('abstention'),
            },
            clinician_assessment=str(label_val or action)[:255],
            clinician_observation=str(data.get('reason') or ''),
            disagreement_reasons=[str(data.get('reason') or action)[:300]],
            escalated_for_review=False,
        )
        CuratedFeedbackRecord.objects.create(
            analysis=analysis,
            created_by=request.user,
            review_state=review_status,
            image_sha256=analysis.image_sha256,
            original_model_score=mo.get('rawScore') if isinstance(mo.get('rawScore'), (int, float)) else None,
            clinician_label=str(label_val or action)[:255],
            clinician_rationale=str(data.get('reason') or ''),
            uncertainty_level=str((mo.get('uncertainty') or {}).get('uncertaintyLevel', ''))[:32],
            is_approved_for_research=False,
        )

    event_payload = _review_audit_payload(data)
    if 'reason' in event_payload and isinstance(event_payload['reason'], str):
        event_payload['reason'], _ = redact_phi(event_payload['reason'])
    event_payload['resultingReviewState'] = review_status
    AnalysisEvent.objects.create(
        analysis=analysis,
        user=request.user,
        event_type=action_to_event_type.get(action, action),
        payload=event_payload,
        request_id=_request_id(request),
    )
    return Response(AnalysisSerializer(analysis).data, status=status.HTTP_200_OK)


analysis_action.cls.throttle_scope = 'actions'


def _workflow_queryset(user):
    queryset = Analysis.objects.select_related('user', 'assigned_to').prefetch_related('events')
    if getattr(user, 'has_reviewer_privileges', user.is_staff):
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
@throttle_classes([ScopedRateThrottle])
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
        is_privileged = getattr(request.user, 'has_reviewer_privileges', request.user.is_staff)
        if not is_privileged and analysis.user_id != request.user.id:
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
        request_id=_request_id(request),
    )
    return Response(AnalysisSerializer(analysis).data, status=status.HTTP_200_OK)


review_workflow_action.cls.throttle_scope = 'actions'
