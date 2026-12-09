"""Centralized DRF exception handler returning safe, structured error payloads."""

from __future__ import annotations

import logging

from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import Http404
from rest_framework import status
from rest_framework.exceptions import APIException, Throttled
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

from .logging_utils import get_request_id

logger = logging.getLogger(__name__)


def custom_exception_handler(exc, context):
    request = context.get('request') if isinstance(context, dict) else None
    request_id = getattr(request, 'request_id', None) or get_request_id()

    if isinstance(exc, DjangoValidationError):
        detail = exc.message_dict if hasattr(exc, 'message_dict') else {'detail': exc.messages}
        return Response(
            {
                'error': 'Validation failed.',
                'code': 'validation_error',
                'details': detail,
                'requestId': request_id,
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    response = drf_exception_handler(exc, context)
    if response is not None:
        data = response.data
        if isinstance(exc, Throttled):
            message = 'Too many requests. Please wait and try again.'
            payload = {
                'error': message,
                'code': 'rate_limited',
                'retryAfterSeconds': exc.wait,
                'requestId': request_id,
            }
            response.data = payload
            return response

        if isinstance(data, dict):
            # Preserve existing DRF field validation dictionaries (e.g. {'username': [...]})
            # so existing frontend normalizers and API tests keep exact compatibility,
            # while enriching standard detail/error payloads with requestId.
            if 'detail' in data and 'error' not in data:
                data['error'] = str(data['detail'])
            if 'requestId' not in data:
                data['requestId'] = request_id
        elif isinstance(data, list):
            response.data = {
                'error': str(data[0]) if data else 'Request failed.',
                'details': data,
                'requestId': request_id,
            }
        return response

    if isinstance(exc, Http404):
        return Response({'error': 'Resource not found.', 'code': 'not_found', 'requestId': request_id}, status=status.HTTP_404_NOT_FOUND)

    if isinstance(exc, APIException):
        return Response(
            {'error': str(exc.detail), 'code': 'api_error', 'requestId': request_id},
            status=exc.status_code,
        )

    logger.exception('Unhandled API exception', exc_info=exc)
    return Response(
        {
            'error': 'An internal server error occurred.',
            'code': 'internal_error',
            'requestId': request_id,
        },
        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
    )
