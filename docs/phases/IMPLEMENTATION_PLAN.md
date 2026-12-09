# MedAdapt AI — Implementation Plan

## Phase 1: Technical Stabilization & Security Hardening (Backend — `backend/core`)

1. **Dependencies & Environment Validation**
   - Update `backend/core/requirements.txt` with patched versions (`Django>=5.2.9,<5.3`, `Pillow>=11.1.0,<13`, `PyJWT>=2.10.1,<3`, `requests>=2.32.4,<3`, `python-dotenv>=1.0.1`, `python-dateutil>=2.9.0`, `gunicorn>=23.0.0`, `whitenoise>=6.8.0`).
   - Create `core/env_validation.py` and invoke from `core/settings.py` to validate integer bounds (`XRAY_MAX_UPLOAD_BYTES`, `XRAY_MAX_PIXEL_COUNT`, `XRAY_MAX_AUDIO_BYTES`), `COOKIE_SAMESITE`, `DJANGO_SECRET_KEY` strength in production (`DEBUG=False`), `ALLOWED_HOSTS`, and `DATABASE_URL` (honoring custom port).

2. **Observability, Centralized Error Handling & Health/Readiness**
   - Add `core/middleware.py` (`RequestIDMiddleware`) to read/generate `X-Request-ID`, bind it to thread-local logging context, and return `X-Request-ID` in every HTTP response.
   - Add `core/logging_utils.py` (`SensitiveDataFilter`, `JsonFormatter`) and configure `LOGGING` in `settings.py` so passwords, JWTs, cookies, API keys, and raw payloads are redacted.
   - Add `core/exceptions.py` (`custom_exception_handler`) configured as DRF `EXCEPTION_HANDLER` for uniform `{error, code, requestId, details?}` responses without leaking tracebacks.
   - Add `/health/` (liveness) and `/ready/` (readiness checking DB connectivity and `pneumonia_model.keras` artifact availability) in `core/urls.py`.

3. **Authentication, RBAC & Rate Limiting**
   - Add `role` field (`clinician`, `reviewer`, `admin`) to `auth_service.CustomUser` with Django migration `0004_customuser_role.py`.
   - Enforce `user.is_active` in `CookieJWTAuthentication` and `refresh_view`; enforce case-insensitive unique `email` in `UserSerializer`; minimize exposed fields in `UserSerializer`.
   - Add DRF `ScopedRateThrottle` rates in `settings.py` and decorators/throttle classes for `auth_login`, `auth_signup`, `auth_refresh`, `inference`, `stt`, and `actions`.

4. **Upload Content Validation, Inference Stability & Audit Integrity**
   - Update `imaging_service/quality_gate.py`: validate image magic bytes (`PNG`/`JPEG`), run `Image.verify()`, reject disallowed formats and decompression bombs cleanly, and return structured quality payloads.
   - Update `imaging_service/views.py`:
     - Extract shared `_run_image_analysis_pipeline()` helper so `upload_scan` and `multimodal_diagnosis` share one reliable code path without duplication.
     - Validate uploaded audio size and magic bytes/MIME in `transcribe_symptoms`; sanitize `language` parameter across all STT providers (`stt_deepgram.py`, `stt_whisper.py`, `stt_gemini.py`).
     - Strip original filename from `image_metadata` (store only sanitized format, content type, size, dimensions).
   - Update `imaging_service/vital_validation.py` & `knowledge_base.py`: validate `gender` against allowlist and guard `gender` handling safely.
   - Update `imaging_service/models.py` & `0010_analysisevent_sequence.py`: add monotonic `sequence` per analysis on `AnalysisEvent`, include it in `_canonical_payload` and `verify_chain`, and add `/api/analyses/<uuid:analysis_id>/audit-verify` endpoint + management command `verify_audit_chains`.
   - Restrict `WorkflowActionSerializer` assignable targets to active users and enforce RBAC/object-level checks across `analysis_detail`, `analysis_action`, `review_workflow_action`, and `evaluation_views.py`.

---

## Phase 2: Frontend Stabilization & UX Recovery States (`xraysetu/`)

1. **Fix Build/Lint/TypeScript Errors & Remove Dead/Insecure Code**
   - Fix `components/ui/HeatmapViewer.test.tsx` (`vi` import) so `tsc --noEmit` passes with 0 errors.
   - Add ESLint config (`eslint.config.mjs` / `.eslintrc.json`) so `npm run lint` runs non-interactively in CI.
   - Delete `constants/users.ts` (hardcoded credentials), `components/ui/temp/RegisterForm.tsx`, `app/test-api/`, `app/test-config/`, `app/test-login/`, root `test-login.js`, `test-frontend-config.js`, and remove broken `/sw.js` registration.
   - Fix `lib/auth.ts` or align/deprecate cleanly so no broken `{ email, password }` login call remains.

2. **Strengthen Auth Lifecycle & API Client**
   - Update `hooks/useAuth.tsx` to verify session state with `GET /auth/profile/` on mount in live mode (clearing stale `sessionStorage` on 401) and `await` `/auth/logout/` before routing to `/login`.
   - Update `utils/apiClient.ts` to redact sensitive logging in production and expose structured `requestId`/status details cleanly.

3. **Improve Analysis, Result & Review Queue Flows**
   - `app/analyze/page.tsx`: remove dead `handleAnalyze` function, validate `PatientVitalsForm` (`diastolicBP <= systolicBP`, clean numeric handling, explicit "Vitals saved" state), fix UTC off-by-one in `calculateAge`, and display field-level backend `invalidFields` errors + retry/recovery actions.
   - `components/ui/ImageUploader.tsx`: fix `handleUpload` / `autoUpload` contract so it validates and stages image or integrates cleanly without calling `/api/upload-scan` without vitals.
   - `app/result/page.tsx`: support loading persisted analyses via `/result?analysisId=<uuid>` from `GET /api/analyses/<id>` (including `auditEvents` and server-side audit integrity status), add explicit loading/empty/error/recovery states, and fix PDF export localization summary.
   - `app/review-queue/page.tsx`: add direct "Open in result workspace" link to `/result?analysisId=<id>` and clean error/empty/loading states.
   - `app/about/page.tsx`, `app/contact/page.tsx`, `components/ui/Footer.tsx`, `app/page.tsx`: remove SSR `mounted` blank flash on Home, align About copy with non-clinical prototype designation, add honest prototype notice on Contact, and replace `#` dead footer links.

---

## Phase 3: Developer Experience, Containerization & CI/CD

1. **Reproducible Environment**: Root `.env.example`, `backend/core/Dockerfile`, `xraysetu/Dockerfile`, `docker-compose.yml` (PostgreSQL 16, Django + Gunicorn, Next.js standalone) with healthchecks.
2. **Automated Regression Tests**: Expand backend tests (`test_security_and_hardening.py`: RBAC, magic-byte upload rejection, audio limits, health/ready, audit verification, rate limiting, OAuth/signup/active-user checks, `/api/upload-scan`) and frontend Vitest tests (`useAuth`, `PatientVitalsForm`, `ResultPage`).
3. **CI Pipeline & Documentation**: Add `.github/workflows/ci.yml` (backend check/migrations/tests + pip-audit/secret check; frontend lint, typecheck, tests, build, npm audit) and update `README.md` with Docker, setup, and troubleshooting guides.
