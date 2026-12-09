"""Startup environment-variable validation for MedAdapt AI."""

from __future__ import annotations

import os
from urllib.parse import urlparse
from django.core.exceptions import ImproperlyConfigured


INSECURE_SECRET_KEYS = frozenset({
    'replace-with-a-long-random-secret',
    'development-only-change-me',
    'development-only-insecure-key-change-me',
    'changeme',
    'secret',
})

VALID_SAMESITE_POLICIES = frozenset({'Lax', 'Strict', 'None'})


def parse_positive_int(name: str, default: int, *, minimum: int = 1, maximum: int | None = None) -> int:
    raw = os.getenv(name)
    if raw is None or not str(raw).strip():
        return default
    try:
        value = int(str(raw).strip())
    except ValueError as exc:
        raise ImproperlyConfigured(f'{name} must be an integer.') from exc
    if value < minimum or (maximum is not None and value > maximum):
        bound = f'between {minimum} and {maximum}' if maximum is not None else f'>= {minimum}'
        raise ImproperlyConfigured(f'{name} must be {bound}.')
    return value


def validate_secret_key(secret_key: str | None, *, debug: bool) -> str:
    if not secret_key:
        if debug:
            return 'development-only-insecure-key-change-me'
        raise ImproperlyConfigured('DJANGO_SECRET_KEY must be set when DJANGO_DEBUG is false.')
    if not debug:
        if secret_key in INSECURE_SECRET_KEYS or len(secret_key) < 32:
            raise ImproperlyConfigured(
                'DJANGO_SECRET_KEY must be at least 32 characters and not a placeholder when DJANGO_DEBUG is false.'
            )
    return secret_key


def validate_cookie_samesite(value: str | None) -> str:
    policy = (value or 'Lax').strip()
    if policy not in VALID_SAMESITE_POLICIES:
        raise ImproperlyConfigured(f'COOKIE_SAMESITE must be one of {sorted(VALID_SAMESITE_POLICIES)}.')
    return policy


def parse_database_url(database_url: str | None) -> dict | None:
    if not database_url:
        return None
    parsed = urlparse(database_url)
    if parsed.scheme not in {'postgres', 'postgresql'}:
        raise ImproperlyConfigured('DATABASE_URL must use the postgres:// or postgresql:// scheme.')
    name = (parsed.path or '').lstrip('/')
    if not name or not parsed.hostname:
        raise ImproperlyConfigured('DATABASE_URL must include both a hostname and a database name.')
    try:
        port = parsed.port or 5432
    except ValueError as exc:
        raise ImproperlyConfigured('DATABASE_URL contains an invalid port.') from exc
    return {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': name,
        'USER': parsed.username or '',
        'PASSWORD': parsed.password or '',
        'HOST': parsed.hostname,
        'PORT': port,
        'CONN_MAX_AGE': parse_positive_int('DB_CONN_MAX_AGE', 60, minimum=0, maximum=3600),
    }


def validate_allowed_hosts(raw_hosts: str, *, debug: bool) -> list[str]:
    hosts = [host.strip() for host in raw_hosts.split(',') if host.strip()]
    if not debug and (not hosts or '*' in hosts):
        raise ImproperlyConfigured('DJANGO_ALLOWED_HOSTS must list explicit hostnames when DJANGO_DEBUG is false.')
    return hosts
