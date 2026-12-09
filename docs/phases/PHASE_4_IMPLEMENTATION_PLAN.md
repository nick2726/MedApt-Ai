# Phase 4 Implementation Plan — MedAdapt AI

## 1. Design & Engineering Principles

- **Restrained Clinical Aesthetic**: Eliminate decorative blobs, generic emojis, glassmorphism hype, and unverified accuracy claims. Adopt high-legibility dark (`Radiology Reading Room`) and light (`Clinical Daylight`) themes using semantic CSS design tokens (`globals.css`).
- **Scan-First Hierarchy**: Prioritize unobstructed chest radiograph inspection (`HeatmapViewer`) flanked by collapsible case metadata and structured AI/evidence/review panels with persistent focus & layout preferences (`localStorage`).
- **Safety Invariants Preserved**: Critical disclaimers (`unvalidated research prototype`, `uncalibrated raw score`, `clinician retains final authority`) and active abstention warnings stay pinned regardless of collapsed panels or mode switches.
- **Zero Fake Data or Disconnected Buttons**: Every workstation control, analytics metric, evidence link, copilot action, queue export, and demo scenario either connects to verified Django endpoints or is explicitly labeled `Synthetic Demo Fixture`.

## 2. Phased Architecture & File Plan

```mermaid
flowchart LR
    DS["Step 2: Semantic Design System & Primitives (globals.css, ui/primitives.tsx, ThemeToggle.tsx)"] --> NAV["Step 3: AppShell Sidebar + Topbar + Breadcrumbs (components/layout/AppShell.tsx)"]
    NAV --> WS["Step 4: 3-Panel Workstation & Upgraded Viewer (/result, HeatmapViewer.tsx)"]
    WS --> UP["Step 5: Scan Upload + Honest Stages + DICOM Header Check (/analyze, utils/dicomInspect.ts)"]
    WS --> AD["Step 6-9: Adaptive Tabs, RAG Evidence Filter, Copilot Controls, Side-by-Side HITL, Replay, Longitudinal Compare"]
    NAV --> LIB["Step 10: Case Library Search/Pagination/Export & Extended Analytics (/review-queue, /evaluation)"]
    NAV --> DEMO["Step 11: Clinical Landing Page & 8-Scenario Hackathon Demo (/page.tsx, /demo/page.tsx)"]
    DEMO --> QA["Step 12-13: WCAG Accessibility, Bundle/Lazy Optimization, Vitest & Documentation"]
```

| Step | Deliverables & Affected Files |
|---|---|
| **Step 2: Design System & Primitives** | `app/globals.css` (Light + Dark tokens), `app/layout.tsx`, `components/ui/ThemeToggle.tsx`, `components/ui/DesignPrimitives.tsx` (Button, Badge, Alert, EmptyState, SkeletonBlock, TooltipHint) |
| **Step 3: Navigation & App Shell** | `components/ui/Navbar.tsx`, `components/layout/AppShell.tsx` (collapsible workflow sidebar, breadcrumbs, role badge, global case ID/search jump, theme switch) |
| **Step 4: 3-Panel Clinical Workstation** | `components/ui/HeatmapViewer.tsx` (brightness, invert, fit-to-viewport, fullscreen, keyboard shortcuts), `app/result/page.tsx` (collapsible left/right panels, focus mode, persisted layout widths) |
| **Step 5: Upload & DICOM Inspection** | `utils/dicomInspect.ts` (safe read-only DICOM Part-10 metadata + uncompressed grayscale preview check), `components/ui/ImageUploader.tsx`, `app/analyze/page.tsx` (real upload + honest backend stage tracker + quality failure retry UX) |
| **Step 6–7: Adaptive, Evidence & Copilot** | `components/ui/FindingEvidenceExplorer.tsx` (search within citations, source filter, expandable passages, document preview), `components/ui/ClinicalCopilot.tsx` (copy answer, reset session, suggested questions, stop/abort, citation drawer) |
| **Step 8–9: HITL Comparison, Replay & Longitudinal** | `app/result/page.tsx` (side-by-side Original AI vs Clinician revision panel), `components/ui/DecisionReplayPanel.tsx` (filterable event timeline & JSON audit export), `components/ui/LongitudinalComparePanel.tsx` (select prior case from `/api/review-queue` & `/api/analyses/<id>`, synchronized zoom/pan & metadata diff) |
| **Step 10: Case Library & Analytics** | `app/review-queue/page.tsx` (search, sort, model-version filter, quick queues, pagination, JSON/CSV export), `app/evaluation/page.tsx` (RAG benchmark fetch from `/api/knowledge/evaluate`, review metrics summary, `Phase 5 Evaluation Pending` banner) |
| **Step 11: Landing Page, About & Demo Sandbox** | `app/page.tsx` (clinical hero, problem/solution, interactive workstation preview, architecture, trust boundaries — zero hype), `app/about/page.tsx` (clean typography without blobs), `app/demo/page.tsx` (8 isolated hackathon scenarios + reset) |
| **Step 12–13: A11y, Performance, Tests & Docs** | Skip-to-content link, reduced motion, ARIA tabs/dialogs, dynamic imports for heavy charts/PDF, Vitest test expansion, `next build`, Django check, and all 11 Phase 4 Markdown deliverables |
