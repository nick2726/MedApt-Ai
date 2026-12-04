"""Authenticated status endpoint for optional RAG and MCP integrations."""

from django.conf import settings
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from auth_service.authentication import CookieJWTAuthentication


@api_view(['GET'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def integration_status(request):
    """Return safe integration configuration status without secret values."""
    return Response({
        'status': 'ok',
        'integrations': settings.INTEGRATION_CONFIG.public_status(),
    })
