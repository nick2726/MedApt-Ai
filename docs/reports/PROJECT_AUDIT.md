# MedAdapt AI — Comprehensive Project Audit

**Audit Date:** 2026-12-05  
**Repository Root:** `D:\Techgium\Xray-Setu-master\Xray-Setu-master`  
**Designation:** Non-clinical research and demonstration prototype (must not be used for clinical diagnosis, triage, or treatment).

---

## 1. Executive Summary & Baseline Verification Results

MedAdapt AI is a chest X-ray clinical decision-support research prototype consisting of a Next.js 15 App Router frontend (`xraysetu/`) and a Django 5.2 + Django REST Framework backend (`backend/core/`) with a bundled Keras binary pneumonia classifier (`pneumonia_model.keras`) and Grad-CAM localization.

### Baseline Checks Observed Prior to Remediation

| Check | Command | Result | Notes |
| --- | --- | --- | --- |
| Backend `.venv` check | `.venv\Scripts\python.exe manage.py check` | **Failed** | `SystemCheckError (fields.E210)`: `.venv` has Python 3.14.6 `pyvenv.cfg` over Python 3.11 `.pyd` extensions (`ImportError: cannot import name '_imaging' from 'PIL'`). |
| Backend `.venv311` check | `.venv311\Scripts\python.exe manage.py check` | **Passed** | 0 system check issues (requires Python 3.11.6 at `D:\python\python.exe`). |
| Backend migrations check | `.venv311\Scripts\python.exe manage.py makemigrations --check` | **Passed** | No pending model changes detected. |
| Backend test suite | `.venv311\Scripts\python.exe manage.py test` | **Passed (51/51)** | 51 tests passed in 40.060s; however, `/api/upload-scan`, `/api/symptoms/transcribe`, `/auth/signup/`, `/auth/google/*`, and `/api/evaluation/*` lack dedicated API tests. |
| Frontend unit/component tests | `npm test -- --run` (Vitest) | **Passed (42/42)** | 19 test files, 42 tests passed. |
| Frontend TypeScript check | `npx tsc --noEmit` | **Failed (1 error)** | `xraysetu/components/ui/HeatmapViewer.test.tsx:31` — `error TS2304: Cannot find name 'vi'`. |
| Frontend ESLint | `npm run lint` | **Failed** | No ESLint config file exists; `next lint` blocks on interactive setup prompt. |
| Frontend production build | `npm run build` | **Passed** | Built 17 static pages; includes unauthenticated debug routes (`/test-api`, `/test-config`, `/test-login`). |

---

## 2. Feature Classification Matrix

Every capability in the repository is classified using the required taxonomy:
- **Fully implemented and verified**
- **Implemented but unverified**
- **Partially implemented**
- **Mocked or simulated**
- **Missing**
- **Broken**

| Feature / Component | Classification | File References | Observations & Dependencies |
| --- | --- | --- | --- |
| **Cookie JWT Auth (Login / Refresh / Logout / Profile / CSRF)** | Implemented but unverified (partial gaps) | `backend/core/auth_service/views.py`, `authentication.py`, `xraysetu/utils/apiClient.ts` | Cookie rotation + blacklisting + CSRF work in backend tests (`test_api.py`). However, `refresh_view` does not check `user.is_active`, `CustomUser` email uniqueness is unenforced, and frontend `useAuth.tsx` does not verify session cookies with `/auth/profile/` on mount. |
| **User Signup** | Implemented but unverified | `backend/core/auth_service/views.py`, `serializers.py`, `xraysetu/components/ui/RegisterForm.tsx` | Backend creates `CustomUser`, but `UserSerializer` allows duplicate emails and exposes `birth_date` / `bio`; frontend client-side password minimum (`6`) disagrees with Django `MinimumLengthValidator` (`8`). |
| **Google OAuth2 Sign-In** | Implemented but unverified | `backend/core/auth_service/views.py`, `xraysetu/app/auth/google/callback/page.tsx` | Server-side state cookie + `id_token.verify_oauth2_token` implemented, disabled when env vars unset. No automated tests exist for `google_start_view` / `google_callback_view` or `email` collision handling. |
| **Legacy Frontend Auth Helper (`lib/auth.ts`)** | **Broken** | `xraysetu/lib/auth.ts` | Sends `{ email, password }` instead of `{ username, password }`, omits `credentials: 'include'` and `X-CSRFToken`, and is inconsistent with `hooks/useAuth.tsx`. |
| **Chest X-Ray Quality Gate** | Implemented but unverified (security gap) | `backend/core/imaging_service/quality_gate.py` | Evaluates size, pixel count, dimensions, aspect ratio, sharpness, and intensity stats. Lacks magic-byte / format allowlist verification (`PNG`/`JPEG`) and `Image.verify()`, and `MAX_UPLOAD_BYTES` env errors crash at import time. |
| **Pneumonia Binary Classifier (`pneumonia_model.keras`)** | Fully implemented and verified | `backend/core/imaging_service/model/model_loader.py`, `model_predict.py` | Loads bundled `.keras` artifact, exposes SHA-256 version fingerprint and uncalibrated score (`0..1`). Verified via `test_localization.py` and `test_api.py` (mocked in API view test). |
| **Grad-CAM Localization** | Fully implemented and verified | `backend/core/imaging_service/model/localization.py`, `tests/test_localization.py` | Generates model-derived PNG overlay for bundled model; explicitly returns `unavailable` if no 4D conv layer or gradients exist. |
| **Clinical Heuristic Scoring (`knowledge_base.py`)** | Partially implemented | `backend/core/imaging_service/knowledge_base.py`, `vital_validation.py` | Bayesian-style heuristic kept separate from image model (`has_pneumonia=False`). Bug: `gender.upper()` crashes with `AttributeError` if `gender` is `None` or non-string; `vital_validation.py` does not validate `gender`. |
| **Multimodal Diagnosis API (`/api/diagnosis/multimodal`)** | Partially implemented | `backend/core/imaging_service/views.py` (`L374-486`), `xraysetu/app/analyze/page.tsx` | Works with quality gate, model, Grad-CAM, heuristics, and audit creation. Stores original uploaded filename in `image_metadata` (PII risk). Frontend `analyze/page.tsx` swallows structured `invalidFields` validation errors and shows a generic message. |
| **Legacy Upload Scan API (`/api/upload-scan`) & `ImageUploader.tsx` Auto-Upload** | **Broken** | `backend/core/imaging_service/views.py` (`L235-346`), `xraysetu/components/ui/ImageUploader.tsx` (`L139-151`) | `ImageUploader.tsx` sends `upload_only=true` without `birthdate` to `/api/upload-scan`, which always returns `400 Birthdate is required`. `upload_scan` duplicates `multimodal_diagnosis` logic with inconsistent response fields. |
| **Voice Symptom Transcription (STT)** | Implemented but unverified | `backend/core/imaging_service/views.py` (`L348-371`), `stt_whisper.py`, `stt_deepgram.py`, `stt_gemini.py`, `nlp_symptoms.py` | Unverified against providers; lacks audio size limit, audio content/MIME validation, and safe URL query encoding (`language` concatenated directly into Deepgram URL). |
| **Clinician Review Actions & Hash-Chained Audit Log** | Partially implemented | `backend/core/imaging_service/models.py`, `views.py`, `tests/test_api.py` | Hash chain implemented with `select_for_update()`. Bug/risk: `AnalysisEvent.save()` orders by `('-created_at', '-id')` using UUID4 primary keys, which can break deterministic chain ordering when two events share a timestamp. No audit-chain verification API endpoint exists. |
| **Clinician Review Queue & Workflow (`/review-queue`)** | Implemented but unverified (auth/UX gaps) | `backend/core/imaging_service/views.py`, `workflow_serializers.py`, `xraysetu/app/review-queue/page.tsx` | Queue listing, filters, assignment, and notes work in tests. `WorkflowActionSerializer` exposes `User.objects.all()` PKs without active/role filtering; queue UI has no direct link to open the persisted case in `/result`. |
| **Result Workspace (`/result`) & PDF Export** | Partially implemented | `xraysetu/app/result/page.tsx`, `utils/analysisAdapter.ts` | Only loads from `sessionStorage`; cannot load a persisted analysis by `?analysisId=<id>`. Audit history is always empty on initial load because `/api/diagnosis/multimodal` returns `audit.eventCount`, not `audit.events`. PDF report hardcodes unavailable localization even when a heatmap is present. |
| **Demo Mode Fixtures** | Fully implemented and verified | `xraysetu/utils/demoAnalysis.ts`, `mockService.ts`, `lib/config.ts` | Explicitly labelled synthetic fixtures gated by `NEXT_PUBLIC_API_URL` containing `demo`. |
| **Clinical Copilot & Controlled Tools (Local Read-Only)** | Fully implemented and verified | `xraysetu/utils/clinicalCopilot.ts`, `controlledTools.ts` | Deterministic, grounded in normalized analysis fields; refuses treatment advice and write actions. |
| **RAG & MCP Integrations** | **Mocked or simulated / Disabled** (fail-closed) | `backend/core/core/integration_config.py`, `imaging_service/integration_views.py`, `IntegrationStatusPanel.tsx` | Intentionally disabled by default (`RAG_ENABLED=false`, `MCP_ENABLED=false`); returns explicit `unavailable`/`disabled` status without secret exposure. |
| **Human-AI Evaluation APIs & Metrics** | Implemented but unverified | `backend/core/imaging_service/evaluation_views.py`, `evaluation_metrics.py` | Evaluation math tested in `test_evaluation_metrics.py`; API endpoints (`evaluation_cases`, `evaluation_decisions`) have zero API tests and lack researcher/staff RBAC guardrails. |
| **Contact Page Form** | **Mocked or simulated** | `xraysetu/app/contact/page.tsx` | Uses `setTimeout(..., 1500)` to fake submission without a backend endpoint or prototype notice. |
| **About Page Copy** | **Broken / Non-compliant** | `xraysetu/app/about/page.tsx` | Claims "tailored, evidence-based recommendations", "high accuracy", and "continuously monitored and validated", contradicting `MODEL_CARD.md` and non-clinical prototype requirements. |
| **Service Worker (`/sw.js`) & Footer Legal Links** | **Broken** | `xraysetu/components/ui/ServiceWorkerRegistration.tsx`, `Footer.tsx` | Registers `/sw.js` which does not exist (404 on every load); Footer links `#` for Privacy Policy / Terms of Use. |
| **Dead / Debug / Credential-bearing Artifacts** | **Security / Hygiene Defect** | `xraysetu/constants/users.ts`, `components/ui/temp/RegisterForm.tsx`, `app/test-*`, `test-login.js`, `test-frontend-config.js`, `utils/predictionService.ts` | `constants/users.ts` contains hardcoded passwords (`admin123`, `pass123`); `temp/RegisterForm.tsx` is unused duplicate code; `/test-api`, `/test-config`, `/test-login` are exposed in production build. |
| **Health & Readiness Endpoints** | **Missing** | `backend/core/core/urls.py` | No `/health/` or `/ready/` endpoints exist. |
| **Centralized Exception Handling & Structured Logging** | **Missing** | `backend/core/core/settings.py` | No `LOGGING` config, no `X-Request-ID` middleware, no PII/secret log redaction filter, no DRF `EXCEPTION_HANDLER`. |
| **RBAC & Object-Level Role Model** | **Missing / Incomplete** | `backend/core/auth_service/models.py`, `imaging_service/views.py` | Relies solely on `is_staff` and `user`/`assigned_to`. No explicit role field (`clinician`, `reviewer`, `admin`) or role enforcement. |
| **Reproducible Dev Environment & CI/CD** | **Missing** | Repository root | No `Dockerfile`, `docker-compose.yml`, root `.env.example`, or `.github/workflows/` CI pipeline. |

---

## 3. Prioritized Remediation Roadmap

### Critical / High Severity
1. **Fix Python environment & dependency hygiene** (`backend/core/requirements.txt`): Add missing `python-dateutil`, replace meta `dotenv` with `python-dotenv`, upgrade vulnerable `Pillow`, `Django`, `PyJWT`, `requests`, and add `gunicorn`/`whitenoise`.
2. **Add content-based file validation** (`quality_gate.py`, `views.py`): Verify actual image magic bytes / Pillow `verify()` and format allowlist (`PNG`, `JPEG`) before decoding; enforce audio size limit & magic-byte/MIME validation on STT uploads; sanitize `language` parameter.
3. **Fix audit-chain deterministic ordering & verification** (`models.py`, `views.py`): Add monotonic `sequence` per analysis (or deterministic ordering) and expose `/api/analyses/<id>/audit-verify` endpoint; strip patient-identifying filenames from `image_metadata`.
4. **Enforce RBAC, active-user checks, and tighten OAuth/JWT** (`auth_service/`, `imaging_service/`): Add `role` on `CustomUser`, enforce `is_active` on refresh, enforce unique email normalization on signup, restrict assignment targets to active clinicians, and remove PK enumeration.
5. **Fix `knowledge_base.py` & `vital_validation.py` crash/validation gap**: Validate `gender` safely and guard against non-string inputs.
6. **Fix frontend auth verification, error surfacing, and broken flows**:
   - Validate cookie session on mount via `/auth/profile/` in `useAuth.tsx`; await logout before redirecting.
   - Remove hardcoded credentials in `constants/users.ts`, remove dead `components/ui/temp/RegisterForm.tsx`, remove/disable unauthenticated `/test-*` pages and broken `ServiceWorkerRegistration` `/sw.js` 404.
   - Fix `HeatmapViewer.test.tsx` TypeScript error (`import { vi }`), configure ESLint for non-interactive CI runs, fix `analyze/page.tsx` validation error display, fix `PatientVitalsForm.tsx` BP consistency validation, and support loading persisted analyses in `/result?analysisId=...`.

### Medium Severity
7. **Add health (`/health/`) & readiness (`/ready/`) endpoints**, request-ID middleware, structured JSON logging with secret/PII redaction, centralized DRF exception handler, and strict startup environment variable validation.
8. **Add scoped rate limiting** (`auth_login`, `auth_signup`, `inference`, `stt`, `actions`) and resource limits.
9. **Align About/Contact/Footer copy** with non-clinical research prototype constraints.
10. **Provide Docker Compose (`backend` + `frontend` + `postgres`), root `.env.example`, GitHub Actions CI, and expanded regression tests**.
