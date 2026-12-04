# MedAdapt AI Analysis Application

A Clinical Decision Support System (CDSS) web application that assists healthcare professionals in analyzing chest X-ray images using AI-powered diagnostic suggestions. This comprehensive semi-graduation project combines frontend (Next.js), backend (Django), and AI components into a cohesive system with clean architecture principles across three distinct service layers. Completed in under a week, it demonstrates rapid development capabilities without sacrificing code quality or feature richness.

## Features

- Upload and analyze chest X-ray images using AI models
- Record and analyze patient vitals alongside X-ray images
- View returned analysis scores with explicit score provenance and calibration status
- Select context-aware Quick, Evidence, or Explain presentation modes
- Configure clinical setting, task, urgency, explanation depth, and evidence detail
- Display model-provided localization only; otherwise show “Localization unavailable”
- Display technical scan-quality status and analysis limitations from the backend
- Display explicit analysis states including complete, needs_review, quality_failed, indeterminate, unavailable, and invalid_input
- Record clinician question, acceptance, rejection, correction, finalization, and quality-warning override actions
- Capture de-identified human-only, AI-only, and clinician-AI evaluation decisions under a protocol version
- Downloadable decision-support reports
- Light and dark mode for different clinical environments
- Supports explicit API-powered and clearly-labelled synthetic demo modes
- Optional Google sign-in through a server-side OAuth flow with HttpOnly cookies
- Interactive clinical image viewer with zoom, pan, contrast, model-attribution visibility, opacity control, and reset controls
- Inspectable model localization regions when the backend returns them
- Session-only clinician annotation rectangles, kept separate from model attribution and not persisted as clinical findings
- Finding-level evidence explorer with score provenance, calibration status, model version, limitations, missing-context indicators, and safe question capture
- Conservative evidence conflict engine that reports only provider-declared support or contradiction relations
- Authenticated clinician review queue with assignment, priority, filters, case timeline, and structured review notes

## Module 1: Interactive Clinical Intelligence

Module 1 extends the existing result workspace without changing diagnostic inference or clinician finalization controls.

- `components/ui/HeatmapViewer.tsx` provides zoom, pan, contrast, attribution opacity, model-region inspection, and session-only annotation controls. A model overlay is rendered only when the backend returns one; no heatmap or finding is synthesized in the browser.
- `components/ui/FindingEvidenceExplorer.tsx` distinguishes image-model suggestions from clinical heuristics, exposes score type and calibration provenance, and shows only evidence citations returned by the normalized response contract.
- `app/result/page.tsx` passes model localization regions into the viewer and displays the evidence explorer in Evidence view.
- Evidence-grounded answers remain unavailable until an approved traceable evidence provider is configured. Submitted finding questions are recorded in the current interface only and are not presented as generated clinical answers.
- User annotations are intentionally session-only in this module; they are not persisted to the backend or treated as clinician final decisions.

No new runtime dependency was required for Module 1.

## Module 2: Evidence Conflict Engine

Module 2 adds a deterministic comparison panel inside Evidence view. It consumes only evidence records already returned by the normalized response contract and requires each record to include a finding link plus an explicit `supports` or `contradicts` relation.

- `utils/evidenceConflict.ts` produces per-finding assessments and summary counts.
- `components/ui/EvidenceConflictEngine.tsx` provides interactive finding selection, conflict/support counts, returned-source details, and an explicit not-assessable state.
- The engine does not infer contradiction from score magnitude, label wording, missing citations, or unsupported clinical text.
- If an approved evidence provider is not configured, the interface reports that conflict assessment is limited and does not manufacture support, contradiction, or citations.
- Module 2 does not change diagnostic inference, quality gating, clinician finalization, or audit behavior.

No new runtime dependency was required for Module 2.

## Module 3: Advanced Adaptive Assistance

Module 3 makes the existing assistance context actionable at presentation time without changing the underlying analysis.

- `utils/assistanceAdaptation.ts` deterministically maps the selected clinical setting, task, urgency, explanation depth, and evidence level to a transparent presentation plan.
- `components/ui/AdaptiveAssistancePanel.tsx` shows the current emphasis and rationale directly in the result workspace.
- Stat and triage contexts bring review status and technical quality warnings forward; research and expanded evidence contexts bring provenance forward; teaching contexts emphasize explanation and limitations.
- The plan changes display emphasis only. It does not alter model inference, scores, evidence availability, quality status, or clinician finalization authority.

No new runtime dependency was required for Module 3.

## Module 4: Interactive Clinical Copilot

Module 4 adds a bounded, session-only copilot for inspecting the current normalized analysis.

- `utils/clinicalCopilot.ts` handles supported questions deterministically from returned score, provenance, quality, limitations, and evidence fields.
- `components/ui/ClinicalCopilot.tsx` provides question entry, suggested inspection questions, grounded responses, and visible scope boundaries.
- Treatment, medication, management, and unsupported clinical-recommendation requests are explicitly declined.
- Evidence questions remain unavailable when the approved traceable evidence provider is unavailable; the copilot does not browse, invent citations, or generate new findings.
- Questions and responses are not persisted as clinical decisions or audit events in this module.

No new runtime dependency was required for Module 4.

## Module 5: Advanced Explainability

Module 5 adds a transparent explainability panel to Explain view.

- `components/ui/ExplainabilityPanel.tsx` exposes the returned analysis status, technical quality status, score provenance, calibration label, model metadata, localization state, evidence state, and limitations.
- Sections are expandable so clinicians can inspect the processing boundary and returned outputs without overwhelming Quick view.
- The panel does not generate post-hoc causal explanations, infer anatomy from labels, synthesize heatmaps, or convert uncalibrated scores into probabilities.
- The clinician remains the final decision-maker, and all safety limitations remain visible.

No new runtime dependency was required for Module 5.

## Module 6: MCP and Controlled Agent Integration

Module 6 adds a local controlled-tool boundary rather than pretending that an external MCP server is configured.

- `utils/controlledTools.ts` defines three structured, read-only allowlisted operations: analysis summary, technical quality status, and evidence availability.
- `components/ui/ControlledToolPanel.tsx` separates proposal from execution and requires an explicit clinician action before a local tool runs.
- External retrieval, treatment recommendations, diagnosis finalization, image mutation, and audit mutation are not exposed as tools.
- The UI explicitly reports that external MCP transport is not configured; no network connector or agent credential is silently assumed.

No new runtime dependency was required for Module 6.

## Module 7: Professional User Experience

Module 7 adds a Trust Center to the result workspace.

- `components/ui/TrustCenterPanel.tsx` summarizes model provenance, technical quality, evidence availability, localization state, human-review state, audit-event availability, demo/live state, and evaluation limitations.
- Unavailable capabilities remain visible and are not replaced with fabricated metrics or optimistic defaults.
- The panel complements, rather than replaces, the existing human-review and finalization controls.
- No claim of clinical validation, fairness, or calibration is made without an approved labelled patient-level dataset.

No new runtime dependency was required for Module 7.

## Clinician review workflow

The review queue is a server-backed workflow for authenticated clinicians:

- `GET /api/review-queue` returns only cases owned by the clinician, assigned to them, or visible to staff users. Filters include status, priority, urgency, clinical setting, quality status, assignment status, and created/due date ranges.
- `POST /api/review-queue/<analysis-id>/workflow` persists either assignment fields or structured review notes. Assignment changes are restricted to the case owner or staff; assigned clinicians can document review notes and use the existing review actions.
- `AnalysisEvent` entries record assignment and review-note changes through the append-only hash chain. Free-text notes are kept on the case record and are not copied into audit payloads; the queue timeline exposes event type and timestamp only.
- Queue responses intentionally omit raw model output. Finalization remains a separate clinician action and marks an active assignment completed; assignment or notes never finalize an analysis automatically.
- The `/review-queue` frontend page provides filters, assignment controls, structured note forms, and a minimal case timeline while preserving the existing result workspace and human-finalization boundary.

No new runtime dependency was required for the review workflow.

## RAG and MCP integration readiness

Phase 1 adds server-side feature flags and a protected readiness endpoint at `/api/integrations/status`. RAG and MCP are disabled by default. When enabled without complete provider, corpus, vector-store, or MCP-server configuration, the endpoint reports `unavailable` or `misconfigured`; the frontend does not silently fall back to generated or fabricated clinical content.

Configuration is kept in `backend/core/.env` and is never exposed to the browser. The status response reports only safe configuration booleans, limits, and component states; it does not return provider keys, MCP shared secrets, or connection URLs. The current copilot and local controlled tools remain unchanged until the later RAG and MCP integration phases replace them through authenticated backend endpoints.

## Getting Started

### Prerequisites

- Node.js 18+ 
- npm or yarn

### Installation

1. Clone the repository
2. Install dependencies:
   ```
   npm install
   ```
3. Set up environment variables by creating a `.env.local` file:
   ```
   NEXT_PUBLIC_API_URL=http://localhost:8000
   ```

### Development

Run the frontend development server:
```
npm run dev
```

For the backend, use Python 3.11 or 3.12. TensorFlow 2.19 and the pinned scientific packages are not supported by Python 3.14. From `backend/core`, create and activate the environment before installing dependencies:
```
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py runserver localhost:8000
```
Set `DJANGO_SECRET_KEY` before starting the backend. If the `py` launcher does not list Python 3.11, install Python 3.11 and recreate the environment; do not reuse a Python 3.14 virtual environment for this backend.
Production deployments must also set `DJANGO_DEBUG=false`, `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, and `CSRF_TRUSTED_ORIGINS`. Authentication uses `ACCESS_TOKEN_COOKIE_NAME`, `REFRESH_TOKEN_COOKIE_NAME`, `COOKIE_SAMESITE`, and optional `COOKIE_DOMAIN`. Uploads default to a 10 MiB and 25 million pixel limit; override `XRAY_MAX_UPLOAD_BYTES` or `XRAY_MAX_PIXEL_COUNT` only after reviewing deployment capacity.

### Validation

Run the frontend checks from `xraysetu/`:
```
npm test -- --run
npm run build
```

Run the backend checks from `backend/core/` after installing `requirements.txt` and setting `DJANGO_SECRET_KEY`:
```
python manage.py check
python manage.py makemigrations --check
python manage.py migrate --plan
python manage.py test
```

The backend suite covers authentication cookies, CSRF protection, refresh rotation, audit integrity, input validation, quality gating, evaluation metrics, and bundled-model Grad-CAM execution.

### Input and analysis status safety

The backend validates supplied birthdates, blood pressure, temperature, heart rate, and boolean symptom fields. Invalid, non-finite, fractional-integer, inconsistent, future, and out-of-range values return HTTP 400 with an `invalidFields` list. These bounds reject malformed input; they are not diagnostic thresholds.

Analysis responses use explicit states: `complete`, `needs_review`, `quality_failed`, `indeterminate`, `finalized`, `unavailable`, and `error`; malformed requests return `invalid_input` without creating an analysis. `indeterminate` means that no reliable conclusion can be displayed and clinician review is required; it is not a Normal or negative result. Evidence View remains explicitly unavailable until a traceable evidence provider is configured.

### Production Build

```
npm run build
npm start
```

## Project Architecture

The application follows a clean architecture with three distinct service layers:

1. **Frontend Service**: 
   - Built with Next.js 15.3, React 19, TypeScript, and Tailwind CSS
   - Handles user interface, interactions, and data visualization
   - Provides responsive design for various devices and clinical settings
   - Displays a model-derived Grad-CAM overlay only when the backend can compute one; otherwise reports localization as unavailable
   - Includes light/dark mode for different working environments

2. **Backend Service**: 
   - Developed with Django 5.2, Python 3.12, and Django REST Framework
   - Manages API endpoints, authentication, and user management
   - Handles image processing and metadata extraction
   - Validates and echoes the clinician-selected assistance context
   - Rejects multimodal requests without an image rather than producing a vitals-only result

3. **AI Analysis Service**: 
   - Integrates the bundled chest X-ray pneumonia classifier
   - Combines image output with a separate rule-based heuristic layer using patient vitals
   - Returns explicit limitations, score provenance, model metadata, localization status, and durable analysis/audit identifiers
   - Runs technical quality checks before inference and records clinician review actions server-side
   - Does not claim calibrated probabilities, clinical quality validation, grounded evidence retrieval, or localization unless those capabilities are actually returned

### Key Libraries

- **Next.js 15.3** - React framework for server-rendered applications
- **React 19** - UI component library
- **TypeScript** - Type-safe development
- **Tailwind CSS** - Utility-first CSS framework
- **React Dropzone** - For file uploads
- **Recharts** - For data visualization
- **Django 5.2** - Backend web framework
- **Django REST Framework** - API toolkit
- **PyTorch/TensorFlow** - ML model implementation

### Directory Structure

- `/app` - Next.js app directory (pages and layouts)
- `/components` - React components
- `/hooks` - Custom React hooks
- `/utils` - Utility functions
- `/types` - TypeScript type definitions
- `/public` - Static assets
- `backend/core/CLINICAL_EVALUATION_PROTOCOL.md` - Labelled-data evaluation protocol
- `backend/core/HUMAN_AI_STUDY_PROTOCOL.md` - Human-only/AI-only/clinician-AI study protocol
- `backend/core/FAIRNESS_PROTOCOL.md` - Bias and subgroup evaluation protocol
- `backend/core/MODEL_CARD.md` - Model scope and lifecycle documentation
- `backend/core/SECURITY_DEPLOYMENT.md` - Production security checklist

## Core Concepts

### Development Approach

This semi-graduation project was completed in less than a week by implementing:

- Clean architecture principles with three distinct service layers
- Comprehensive error handling and fallback mechanisms
- Dual operation modes (demo or backend integration)
- Test-driven development for core components
- Modular components with clear responsibilities
- Responsive design patterns for all device types
- Explicit live and demo paths without silently fabricating clinical output

### Unified API Client

All network requests are handled through a unified API client (`utils/apiClient.ts`) which provides:

- Consistent error handling and retries
- Authentication token management
- Transparent demo mode detection
- Consistent response formatting

To use the API client:

```typescript
import { apiRequest } from '@/utils/apiClient';

// GET request
const response = await apiRequest({
  endpoint: '/some-endpoint',
  method: 'GET',
  requiresAuth: true
});

// POST request with JSON body
const response = await apiRequest({
  endpoint: '/submit-data',
  method: 'POST',
  body: { key: 'value' },
  requiresAuth: true
});

// POST with form data
const formData = new FormData();
formData.append('file', fileObject);

const response = await apiRequest({
  endpoint: '/upload',
  method: 'POST',
  body: formData,
  formData: true,
  requiresAuth: true
});
```

### Demo Mode

The application supports a demo mode that works without a backend API. This is useful for:

- Development without a backend
- Demonstrations and presentations
- Testing UI without API dependencies
- A deliberate synthetic demonstration path, selected by configuration

Demo mode is not an automatic fallback for live API failures. Generic API requests return an error in demo mode; analysis and transcription use explicit deterministic adapters and visibly label synthetic output.


### Authentication

The application uses JWT-based authentication with the following features:

- Live authentication through HttpOnly access and refresh cookies
- CSRF protection and server-side refresh-token rotation/blacklisting
- Mock authentication in explicitly labelled demo mode
- No browser-readable JWT storage for live authentication

Authentication state is managed through the `useAuth` hook:

```typescript
const { user, isAuthenticatedUser, login, register, logout, error } = useAuth();
```

### X-Ray Analysis

X-ray image analysis is handled through specialized services that integrate with the unified API client:

- `utils/multimodalService.ts` - Context-aware image and symptom analysis requests
- `utils/analysisAdapter.ts` - Stable normalization for legacy and structured responses
- `utils/demoAnalysis.ts` - Deterministic, visibly-labelled demo fixtures
- `utils/xrayAnalysisService.ts` - Backward-compatible image analysis service

## Development Guidelines

### Adding New Features

1. Use the unified API client for all network requests
2. Ensure demo mode compatibility for all features
3. Write tests for all new functionality
4. Maintain TypeScript type safety

### Testing Strategy

- Unit tests for utilities and hooks
- Component tests for UI elements
- Integration tests for key workflows
- Mock API requests in tests

### Error Handling

All API requests should use the unified error handling from the API client:

```typescript
try {
  const response = await apiRequest({...});
  
  if (response.error) {
    // Handle API error
    console.error(response.error);
    return;
  }
  
  // Handle success
  const data = response.data;
} catch (error) {
  // Handle unexpected errors
}
```

## License

[MIT](LICENSE)

## Author

**Mahmoud Mansy**  
[GitHub Profile](https://github.com/MMansy19)

This semi-graduation project was completed in less than one week, showcasing the ability to rapidly develop a complex medical application with clean architecture principles and comprehensive features.
