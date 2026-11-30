from django.db import IntegrityError
from django.views.decorators.csrf import csrf_protect
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from auth_service.authentication import CookieJWTAuthentication
from .models import EvaluationCase, EvaluationDecision
from .serializers import EvaluationCaseSerializer, EvaluationDecisionSerializer


@api_view(['GET', 'POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@csrf_protect
def evaluation_cases(request):
    if request.method == 'GET':
        cases = EvaluationCase.objects.filter(created_by=request.user).prefetch_related('decisions')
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
    try:
        case = EvaluationCase.objects.get(id=case_id, created_by=request.user)
    except EvaluationCase.DoesNotExist:
        return Response({'error': 'Evaluation case not found'}, status=status.HTTP_404_NOT_FOUND)
    serializer = EvaluationDecisionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    decision = EvaluationDecision.objects.create(
        case=case,
        reviewer=request.user,
        **serializer.validated_data,
    )
    return Response(EvaluationDecisionSerializer(decision).data, status=status.HTTP_201_CREATED)
