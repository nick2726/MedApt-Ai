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

For the backend, install `backend/core/requirements.txt`, set `DJANGO_SECRET_KEY`, and run from `backend/core`:
```
python manage.py migrate
python manage.py runserver
```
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
