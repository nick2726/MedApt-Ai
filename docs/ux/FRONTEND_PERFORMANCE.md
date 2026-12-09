# Frontend Performance & Bundle Report — MedAdapt AI Phase 4

**Measured Build Tool:** Next.js `15.3.1` (`npm run build` / `next build`, production optimized output)  
**Shared Baseline JS:** `102 kB` First Load JS shared by all routes (`chunks/4bd1b696-6a79871836516aa0.js` `53.2 kB`, `chunks/684-f77c71f32abedb4f.js` `46.3 kB`, `2.14 kB` shared runtime).

---

## 1. Observed Route Bundle Sizes (`next build`)

| Route | Route JS Size | First Load JS | Rendering Type |
|---|---|---|---|
| `/` (Clinical Landing) | `7.06 kB` | `116 kB` | Static (`○`) |
| `/about` (Architecture & Safety) | `4.19 kB` | `110 kB` | Static (`○`) |
| `/analyze` (4-Step Upload & DICOM Check) | `29.6 kB` | `135 kB` | Static (`○`) |
| `/auth/google/callback` | `2.93 kB` | `105 kB` | Static (`○`) |
| `/contact` | `3.95 kB` | `106 kB` | Static (`○`) |
| `/demo` (8-Scenario Interactive Sandbox) | `7.99 kB` | `110 kB` | Static (`○`) |
| `/diagnostic` (Health Check) | `1.47 kB` | `103 kB` | Static (`○`) |
| `/evaluation` (Analytics + Recharts) | `112 kB` | `217 kB` | Static (`○`) |
| `/knowledge-base` (Corpus & RAG Eval) | `5.05 kB` | `110 kB` | Static (`○`) |
| `/login` | `2.91 kB` | `118 kB` | Static (`○`) |
| `/register` | `3.23 kB` | `118 kB` | Static (`○`) |
| `/result` (3-Panel Clinical Workstation) | `146 kB` | `255 kB` | Static (`○`) |
| `/review-queue` (Case Library & Workflow) | `7.64 kB` | `117 kB` | Static (`○`) |

> [!NOTE]
> All 17 static page artifacts generated cleanly (`✓ Generating static pages (17/17)`), and local production SSR probing (`next start -p 3105`) verified `HTTP 200` responses across all 10 checked primary routes (`/`, `/about`, `/demo`, `/analyze`, `/result`, `/review-queue`, `/knowledge-base`, `/evaluation`, `/login`, `/diagnostic`).

## 2. Performance Optimizations & Heavy Modules

- **Lightweight Primary Entry Routes**: Public entry routes (`/`, `/demo`, `/about`) ship cleanly between `110 kB` and `116 kB` First Load JS without eagerly loading Recharts or `jsPDF`.
- **Non-Blocking Secondary Telemetry**: On `/evaluation`, `/api/knowledge/evaluate` and `/api/feedback-dataset` run concurrently after primary provenance settles so initial dashboard rendering never stalls if optional analytics endpoints are empty.
- **Lazy Secondary Panels**: On `/result`, `Decision Replay & Trace` and `Controlled Read-Only MCP Tools` render inside `CollapsiblePanelSection` (`defaultOpen={false}`), deferring network calls (`/api/analyses/<id>/replay`) until expanded by the clinician.
- **Client-Side Request Cancellation**: `ClinicalCopilot` aborts superseded `POST /api/analyses/<id>/copilot` requests via `AbortController`.
- **Identified Future Optimization**: `/result` (`255 kB` First Load JS) includes static `jsPDF` import (`handleDownloadReport`), and `/evaluation` (`217 kB` First Load JS) includes `recharts`. Converting both to `next/dynamic` or on-click dynamic `import('jspdf')` would shrink initial First Load JS further in future hardening.
