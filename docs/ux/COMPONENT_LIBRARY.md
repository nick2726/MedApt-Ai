# Component Library Reference — MedAdapt AI Frontend

Every shared component resides under `xraysetu/components/` and uses semantic CSS tokens (`surface-card`, `surface-elevated`, `field-control`, `primary-action`, `secondary-action`) defined in [`globals.css`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/app/globals.css).

## 1. Core Design Primitives (`components/ui/DesignPrimitives.tsx`)

| Component | Key Props | Purpose |
|---|---|---|
| `StatusBadge` | `tone?: 'neutral' \| 'info' \| 'success' \| 'warn' \| 'danger'`, `children`, `className` | High-contrast semantic pill for quality states, abstention flags, and model checksums |
| `ClinicalAlert` | `tone?`, `title`, `children?`, `action?`, `role?: 'status' \| 'alert'` | Inline non-blocking clinical boundary banner, guardrail alert, or recoverable error notice |
| `SkeletonBlock` | `className?` | Reduced-motion-compatible loading placeholder during async API requests |
| `EmptyStatePanel` | `icon?`, `title`, `description`, `action?` | Consistent empty-queue or uninitialized-session recovery card |
| `CollapsiblePanelSection` | `title`, `subtitle?`, `defaultOpen?`, `badge?`, `children` | Accordion card with `aria-expanded` toggle for right-rail secondary tools (`Decision Replay & Trace`, MCP Inspector) |

## 2. Layout & Theme Components

| Component | File | Responsibilities |
|---|---|---|
| `AppShell` | [`components/layout/AppShell.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/components/layout/AppShell.tsx) | Persistent sidebar (`medadapt_sidebar_collapsed`), mobile modal drawer, skip-to-content link, breadcrumbs, global case UUID search, user role badge, `<ThemeToggle />`, logout |
| `ThemeToggle` | [`components/ui/ThemeToggle.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/components/ui/ThemeToggle.tsx) | Switches `document.documentElement.classList` between `dark` (Reading-Room) and `light` (Clinical Daylight) with `localStorage('theme')` |
| `ProtectedRoute` | `components/ProtectedRoute.tsx` | Enforces authenticated session cookie state before rendering protected clinical routes |
| `Footer` | `components/ui/Footer.tsx` | Platform safety disclaimer and secondary links |

## 3. Imaging, Adaptation, RAG & HITL Components

| Component | File | Key Features |
|---|---|---|
| `HeatmapViewer` | [`components/ui/HeatmapViewer.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/components/ui/HeatmapViewer.tsx) | Radiograph windowing (`brightness` + `contrast`), polarity `invert(1)` isolated to scan `<img>`, zoom/pan, fit (`F`), reset (`R`), fullscreen, attribution method switching, side-by-side split (`S`), explicit localization limitations |
| `LongitudinalComparePanel` | [`components/ui/LongitudinalComparePanel.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/components/ui/LongitudinalComparePanel.tsx) | Prior study picker, synced/independent zoom & contrast, overlay toggle, metadata diff table, explicit non-diagnostic visual comparison disclaimer |
| `ImageUploader` | `components/ui/ImageUploader.tsx` | Drag-and-drop PNG/JPEG/`.dcm` intake integrated with [`dicomInspect.ts`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/utils/dicomInspect.ts) (strips DICOM group `0x0010` PHI headers locally and decodes Explicit VR Little Endian pixel arrays) |
| `FindingEvidenceExplorer` | [`components/ui/FindingEvidenceExplorer.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/components/ui/FindingEvidenceExplorer.tsx) | Separates image predictions from clinical heuristics; citation keyword search, publishing-organization filter, expandable verbatim spans, relevance scores |
| `ClinicalCopilot` | [`components/ui/ClinicalCopilot.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/components/ui/ClinicalCopilot.tsx) | Backend Q&A (`POST /api/analyses/<id>/copilot`) with `AbortController` cancel, copy response button, draft reset, suggested questions, guardrail refusal badges |
| `DecisionReplayPanel` | [`components/ui/DecisionReplayPanel.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/components/ui/DecisionReplayPanel.tsx) | Event filter (`All`, `System`, `RAG`, `Clinician`), expandable JSON payload drawer, client-side `Export JSON` trace download |
| `AdaptiveAssistancePanel`, `AssistancePreferences`, `ExplainabilityPanel`, `ControlledToolPanel`, `TrustCenterPanel`, `IntegrationStatusPanel`, `EvidenceConflictEngine` | `components/ui/*.tsx` | Policy invariants display, context controls, pre-sigmoid XAI provenance, approval-gated read-only MCP tool execution, trust center & conflict verification |
