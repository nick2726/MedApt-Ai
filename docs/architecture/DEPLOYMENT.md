# MedAdapt AI — Deployment & Environment Guide

## 1. Environment Modes
- **Local Development**: SQLite (`db.sqlite3`), `DJANGO_DEBUG=true`, Next.js `npm run dev` (`.next-dev/`).
- **Automated Testing**: `manage.py test` (ephemeral SQLite test DB, relaxed test throttles) + `vitest --run`.
- **Hackathon Demo**: Isolated `/demo` route (`NEXT_PUBLIC_API_URL` standard or demo mode) with synthetic fixtures & live benchmark metrics.
- **Hosted Research-Prototype Docker Compose**: PostgreSQL 16 (`db`) + Gunicorn Django (`backend` on `:8000` with auto-migrate + `seed_knowledge_base`) + Next.js standalone (`frontend` on `:3000`) with `.dockerignore` hygiene and healthchecks.

## 2. Docker Compose Launch
```powershell
Copy-Item .env.example .env
# Edit DJANGO_SECRET_KEY (>=32 chars) and POSTGRES_PASSWORD in .env
docker compose up --build -d
```
Verify readiness: `curl http://127.0.0.1:8000/ready/` and open `http://127.0.0.1:3000`.

## 3. Production Guardrails (`DJANGO_DEBUG=false`)
- Requires non-default `DJANGO_SECRET_KEY` (`validate_secret_key`), explicit `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, and `CSRF_TRUSTED_ORIGINS`.
- Automatically enables `SECURE_SSL_REDIRECT`, `HttpOnly` + `Secure` cookies, HSTS (`31536000s`), `X_FRAME_OPTIONS='DENY'`, and `SECURE_CONTENT_TYPE_NOSNIFF=True`.
