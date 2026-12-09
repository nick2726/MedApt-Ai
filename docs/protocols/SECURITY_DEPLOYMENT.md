# Security and Deployment Checklist

Production must set `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=false`, `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, and `CSRF_TRUSTED_ORIGINS`. Use HTTPS, Secure and HttpOnly authentication cookies, explicit SameSite policy, HSTS, and a trusted reverse-proxy configuration.

Authentication uses short-lived access cookies and refresh-cookie rotation with server-side blacklist support. Frontend requests use credentials and CSRF tokens; browser-readable JWT storage is not supported for live authentication.

Before deployment, verify upload size and image decoding limits, strict vital validation, explicit invalid-input responses, throttling, safe error responses, request IDs, log redaction, database migration state, backup/restore, analysis retention, audit retention, and event immutability permissions. Audit event creation locks the parent analysis row to serialize hash-chain predecessors, and review payloads use an explicit allowlist with secret-like keys omitted.

Do not log images, JWTs, passwords, raw refresh tokens, or unnecessary patient identifiers. Run Django checks, migration checks, API tests, frontend type checks, frontend tests, and a production build before release.
