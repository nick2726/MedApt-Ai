"""Structured logging and sensitive-data redaction utilities."""

from __future__ import annotations

import contextvars
import json
import logging
import re
from datetime import datetime, timezone


_request_id_var: contextvars.ContextVar[str] = contextvars.ContextVar('request_id', default='-')

_REDACT_PATTERNS = (
    re.compile(r'(Bearer\s+)[A-Za-z0-9\-._~+/]+=*', re.IGNORECASE),
    re.compile(r'((?:password|passwd|secret|token|api_key|apikey|authorization|cookie|xray_access|xray_refresh)\s*[=:]\s*)[^\s,;]+', re.IGNORECASE),
)


def set_request_id(request_id: str) -> contextvars.Token[str]:
    return _request_id_var.set(request_id or '-')


def reset_request_id(token: contextvars.Token[str]) -> None:
    _request_id_var.reset(token)


def get_request_id() -> str:
    return _request_id_var.get()


def redact_text(value: str) -> str:
    result = value
    for pattern in _REDACT_PATTERNS:
        result = pattern.sub(r'\1[REDACTED]', result)
    return result


class RequestIDFilter(logging.Filter):
    """Attach the current request_id to every log record."""

    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = getattr(record, 'request_id', get_request_id())
        return True


class SensitiveDataFilter(logging.Filter):
    """Redact credential-like fragments from formatted log messages."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = redact_text(record.msg)
        if record.args:
            if isinstance(record.args, tuple):
                record.args = tuple(redact_text(arg) if isinstance(arg, str) else arg for arg in record.args)
            elif isinstance(record.args, dict):
                record.args = {
                    key: (redact_text(val) if isinstance(val, str) else val)
                    for key, val in record.args.items()
                }
        return True


class JsonFormatter(logging.Formatter):
    """Emit structured single-line JSON log records."""

    def format(self, record: logging.LogRecord) -> str:
        payload = {
            'timestamp': datetime.now(timezone.utc).isoformat(),
            'level': record.levelname,
            'logger': record.name,
            'requestId': getattr(record, 'request_id', get_request_id()),
            'message': redact_text(record.getMessage()),
        }
        if record.exc_info:
            payload['exception'] = redact_text(self.formatException(record.exc_info))
        return json.dumps(payload, ensure_ascii=True)
