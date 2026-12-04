# MedAdapt AI

MedAdapt AI is a clinician-centered clinical decision-support prototype for chest X-ray analysis. It combines a Next.js web interface with a Django REST API, a bundled TensorFlow model, technical image-quality screening, explicit uncertainty states, model-derived Grad-CAM localization, and auditable clinician review actions.

> **Clinical safety notice**: MedAdapt AI is a research and demonstration system, not a medical device or a substitute for professional judgment. It must not be used as the sole basis for diagnosis, treatment, triage, or patient-management decisions. The bundled model is not presented as clinically validated, calibrated, or suitable for deployment without appropriate institutional review and validation.

## Capabilities

- Secure clinician authentication using HttpOnly access and refresh cookies.
- CSRF protection, refresh-token rotation, and refresh-token blacklisting.
- Optional Google OAuth sign-in with server-side identity-token verification and the same HttpOnly session cookies.
- Chest X-ray upload with server-side image validation and technical quality checks.
- Explicit analysis states: `complete`, `needs_review`, `quality_failed`, `indeterminate`, `finalized`, `unavailable`, `error`, and `invalid_input`.
- Context-aware presentation preferences for task, urgency, clinical setting, explanation depth, and evidence detail.
- Separate image-model output and clinical heuristic output with score provenance.
- Uncalibrated model scores are labelled explicitly; no unsupported clinical probabilities are shown.
- Model-derived Grad-CAM localization when the loaded model supports it; otherwise localization is explicitly unavailable.
- Clinician question, acceptance, rejection, correction, finalization, and quality-override actions.
- Append-only, hash-chained audit events with payload minimization and tamper verification.
- Evaluation infrastructure for labelled patient-level data, calibration, subgroup analysis, override rate, and human-AI agreement.
- Clearly labelled deterministic demo fixtures that never silently replace live inference failures.

## Repository layout

```text
.
├── backend/
│   ├── core/
│   │   ├── auth_service/           # User accounts and cookie authentication
│   │   ├── imaging_service/        # Upload, quality, inference, review, and audit APIs
│   │   ├── model/                  # Bundled model artifact and inference helpers
│   │   ├── *_PROTOCOL.md           # Clinical and human-AI evaluation protocols
│   │   ├── MODEL_CARD.md           # Model scope and lifecycle documentation
│   │   ├── SECURITY_DEPLOYMENT.md  # Security and deployment checklist
│   │   ├── manage.py
│   │   └── requirements.txt
│   └── .gitignore
├── xraysetu/                       # Next.js frontend source
│   ├── app/                        # Routes and pages
│   ├── components/                 # Reusable UI components
│   ├── hooks/                      # Authentication and application hooks
│   ├── public/                     # Static assets and PWA metadata
│   ├── utils/                      # API, demo, and analysis adapters
│   ├── types/                      # Shared TypeScript types
│   └── package.json
├── README.md
└── .gitignore
```

The `xraysetu` directory is retained as a technical source path for compatibility with existing deployment and development tooling; the product name shown throughout the application is **MedAdapt AI**.

## Requirements

- Python 3.11 or newer supported by the pinned TensorFlow release.
- Node.js 18 or newer and npm.
- SQLite for local development, or PostgreSQL for deployment.
- A supported production WSGI server and reverse proxy for Django deployment.

## Local setup

### 1. Backend

From `backend/core`:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
$env:DJANGO_SECRET_KEY = "development-only-change-me"
$env:DJANGO_DEBUG = "true"
python manage.py migrate
python manage.py runserver 127.0.0.1:8000
```

On macOS/Linux, use `python3 -m venv .venv`, `source .venv/bin/activate`, and `python manage.py runserver`.

### 2. Frontend

In a second terminal, from `xraysetu`:

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

Open <http://localhost:3000>. The backend API is available at <http://127.0.0.1:8000>.

## Environment configuration

Never commit real secrets, tokens, database credentials, patient data, or production environment files. Start from the example files:

- `backend/core/.env.example`
- `xraysetu/.env.example`

Important backend settings include:

- `DJANGO_SECRET_KEY`
- `DJANGO_DEBUG`
- `DJANGO_ALLOWED_HOSTS`
- `DATABASE_URL`
- `CORS_ALLOWED_ORIGINS`
- `CSRF_TRUSTED_ORIGINS`
- `COOKIE_SAMESITE`
- `COOKIE_DOMAIN`
- `XRAY_MAX_UPLOAD_BYTES`
- `XRAY_MAX_PIXEL_COUNT`

The frontend uses `NEXT_PUBLIC_API_URL`. Set it to the deployed Django API URL for live mode. A URL containing `demo` intentionally enables the labelled deterministic demo adapter.

### Google sign-in

Google sign-in is optional and disabled until the backend is configured. In Google Cloud Console, create an OAuth 2.0 Web application client and add the exact backend callback URL to **Authorized redirect URIs**:

```text
http://localhost:8000/auth/google/callback/
```

Then set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, and `FRONTEND_URL` in the backend environment. The frontend button starts the server-side OAuth flow; Google tokens are verified by Django and are never stored in browser storage. For production, use HTTPS URLs, a production-specific client, exact origin allowlists, and a secret manager.

## Verification

### Backend

From `backend/core`, after installing dependencies and setting `DJANGO_SECRET_KEY`:

```powershell
python manage.py check
python manage.py makemigrations --check
python manage.py migrate --plan
python manage.py test
```

The backend suite covers authentication, CSRF, refresh rotation, logout invalidation, quality gating, input validation, indeterminate results, audit integrity, evaluation helpers, and real Grad-CAM execution against the bundled model artifact.

### Frontend

From `xraysetu`:

```powershell
npm test -- --run
npm run build
```

## Production checklist

Before deployment:

1. Set `DJANGO_DEBUG=false`.
2. Generate a unique, high-entropy `DJANGO_SECRET_KEY`.
3. Set exact `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, and `CSRF_TRUSTED_ORIGINS` values.
4. Use PostgreSQL or another supported production database with backups and restore testing.
5. Serve Django behind HTTPS and a trusted reverse proxy.
6. Keep authentication cookies `Secure`, `HttpOnly`, and configured with an explicit SameSite policy.
7. Run migrations as a controlled deployment step.
8. Configure upload-size, pixel-count, throttling, retention, and backup policies.
9. Do not log passwords, JWTs, refresh tokens, raw images, audio, or unnecessary patient identifiers.
10. Run `manage.py check`, migration checks, backend tests, frontend tests, and the production build before release.
11. Validate the model and quality gate on an approved, labelled, patient-level dataset before making clinical claims.
12. Do not present Evidence View as available until a traceable evidence provider is implemented and validated.

## Clinical evaluation boundaries

No clinical performance claim is made by this repository. AUROC, AUPRC, sensitivity, specificity, PPV, NPV, F1, false-negative rate, calibration error, subgroup metrics, and quality-gate performance must only be calculated from an approved labelled patient-level dataset with a documented split and protocol. The included evaluation helpers reject empty, invalid, non-finite, single-class, and patient-leaking input.

Evidence retrieval is intentionally unavailable until an approved traceable provider is selected. Clinicians retain final authority over interpretation and any clinical decision.

## License

Add the project license and institutional usage terms before public production distribution. Until then, treat this repository as a research prototype and review all third-party and dataset licenses before redistribution.
