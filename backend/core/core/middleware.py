"""HTTP middleware for request ID propagation and safe timing."""

from __future__ import annotations

import re
import uuid

from .logging_utils import reset_request_id, set_request_id

_SAFE_REQUEST_ID = re.compile(r'^[A-Za-z0-9._-]{1,128}$')


class RequestIDMiddleware:
    """Attach a validated or generated X-Request-ID to request, logs, and response."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        incoming = (request.headers.get('X-Request-ID') or '').strip()
        request_id = incoming if _SAFE_REQUEST_ID.match(incoming) else str(uuid.uuid4())
        request.request_id = request_id
        token = set_request_id(request_id)
        try:
            response = self.get_response(request)
        finally:
            reset_request_id(token)
        response['X-Request-ID'] = request_id
        return response
