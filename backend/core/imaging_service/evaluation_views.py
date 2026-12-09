import csv
import io
import json
import os

from django.conf import settings
from django.db import IntegrityError
from django.db.models import Q
from django.views.decorators.csrf import csrf_protect
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, parser_classes, permission_classes
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from auth_service.authentication import CookieJWTAuthentication
from evaluation_suite import evaluate_scientific_suite
from .model.model_loader import ModelLoader
from .models import Analysis, EvaluationCase, EvaluationDecision
from .serializers import EvaluationCaseSerializer, EvaluationDecisionSerializer


@api_view(['GET', 'POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@csrf_protect
def evaluation_cases(request):
    if request.method == 'GET':
        cases = (
            EvaluationCase.objects.all()
            if getattr(request.user, 'has_reviewer_privileges', request.user.is_staff)
            else EvaluationCase.objects.filter(created_by=request.user)
        ).prefetch_related('decisions')
        return Response(EvaluationCaseSerializer(cases, many=True).data)
    serializer = EvaluationCaseSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    try:
        case = EvaluationCase.objects.create(created_by=request.user, **serializer.validated_data)
    except IntegrityError:
        return Response({'error': 'This case already exists for the protocol.'}, status=status.HTTP_409_CONFLICT)
    return Response(EvaluationCaseSerializer(case).data, status=status.HTTP_201_CREATED)


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@csrf_protect
def evaluation_decisions(request, case_id):
    queryset = (
        EvaluationCase.objects.all()
        if getattr(request.user, 'has_reviewer_privileges', request.user.is_staff)
        else EvaluationCase.objects.filter(created_by=request.user)
    )
    try:
        case = queryset.get(id=case_id)
    except EvaluationCase.DoesNotExist:
        return Response({'error': 'Evaluation case not found'}, status=status.HTTP_404_NOT_FOUND)
    serializer = EvaluationDecisionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    arm = serializer.validated_data['arm']
    if EvaluationDecision.objects.filter(case=case, reviewer=request.user, arm=arm).exists():
        return Response(
            {'error': f'A decision for arm "{arm}" has already been recorded by this reviewer.'},
            status=status.HTTP_409_CONFLICT,
        )
    decision = EvaluationDecision.objects.create(
        case=case,
        reviewer=request.user,
        **serializer.validated_data,
    )
    return Response(EvaluationDecisionSerializer(decision).data, status=status.HTTP_201_CREATED)


@api_view(['GET'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def evaluation_summary(request):
    """Return active model metadata, real runtime telemetry, and measured system benchmarks."""
    if getattr(request.user, 'has_reviewer_privileges', request.user.is_staff):
        queryset = Analysis.objects.all()
    else:
        queryset = Analysis.objects.filter(Q(user=request.user) | Q(assigned_to=request.user)).distinct()

    analyses = list(queryset.values('status', 'quality_result', 'model_output', 'human_review_status', 'is_demo'))
    total = len(analyses)
    quality_counts = {'passed': 0, 'needs_review': 0, 'failed': 0, 'not_evaluated': 0}
    abstention_count = 0
    latencies: list[float] = []
    status_counts: dict[str, int] = {}

    for row in analyses:
        st = row.get('status') or 'unavailable'
        status_counts[st] = status_counts.get(st, 0) + 1
        qr = row.get('quality_result') if isinstance(row.get('quality_result'), dict) else {}
        qs = qr.get('status', 'not_evaluated')
        quality_counts[qs] = quality_counts.get(qs, 0) + 1
        mo = row.get('model_output') if isinstance(row.get('model_output'), dict) else {}
        abst = mo.get('abstention') if isinstance(mo.get('abstention'), dict) else {}
        if abst.get('abstained'):
            abstention_count += 1
        lat = mo.get('totalLatencyMs')
        if isinstance(lat, (int, float)):
            latencies.append(float(lat))

    latencies.sort()
    mean_latency = round(sum(latencies) / len(latencies), 2) if latencies else None
    p95_latency = round(latencies[max(0, int(len(latencies) * 0.95) - 1)], 2) if latencies else None

    benchmark_path = os.path.join(settings.BASE_DIR, 'benchmark_report.json')
    benchmark_data = None
    if os.path.isfile(benchmark_path):
        try:
            with open(benchmark_path, 'r', encoding='utf-8') as handle:
                benchmark_data = json.load(handle)
        except (OSError, ValueError):
            benchmark_data = None

    return Response({
        'model': ModelLoader.get_instance().get_metadata(),
        'runtimeTelemetry': {
            'totalAnalyses': total,
            'statusCounts': status_counts,
            'qualityCounts': quality_counts,
            'qualityRejectionRate': round(quality_counts.get('failed', 0) / total, 4) if total else None,
            'abstentionCount': abstention_count,
            'abstentionRate': round(abstention_count / total, 4) if total else None,
            'latencySampleCount': len(latencies),
            'meanLatencyMs': mean_latency,
            'p95LatencyMs': p95_latency,
        },
        'systemBenchmark': benchmark_data,
        'clinicalEvaluation': {
            'status': 'unavailable',
            'reason': 'No approved labelled patient-level dataset has been supplied on the server. Upload a labelled evaluation CSV in this panel to measure classification, calibration, and risk-coverage metrics.',
        },
    }, status=status.HTTP_200_OK)


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@parser_classes([MultiPartParser, FormParser, JSONParser])
@csrf_protect
def evaluation_run(request):
    """Compute real scientific evaluation metrics and curves from supplied labelled patient-level data."""
    rows = None
    subgroup_column = request.data.get('subgroupColumn') or None

    if 'file' in request.FILES:
        uploaded = request.FILES['file']
        raw_bytes = uploaded.read(5 * 1024 * 1024 + 1)
        if len(raw_bytes) > 5 * 1024 * 1024:
            return Response({'error': 'Evaluation CSV exceeds 5 MB limit.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            text = raw_bytes.decode('utf-8-sig')
            rows = list(csv.DictReader(io.StringIO(text)))
        except UnicodeDecodeError:
            return Response({'error': 'Evaluation CSV must be valid UTF-8 text.'}, status=status.HTTP_400_BAD_REQUEST)
    elif isinstance(request.data.get('rows'), list):
        rows = request.data.get('rows')

    if not rows:
        return Response(
            {'error': 'Provide either a CSV file or non-empty JSON rows with patient_id, label, and score.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        result = evaluate_scientific_suite(rows, subgroup_column=subgroup_column)
        return Response(result, status=status.HTTP_200_OK)
    except ValueError as exc:
        return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
