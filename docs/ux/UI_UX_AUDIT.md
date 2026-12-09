# UI/UX Audit Report — MedAdapt AI (Pre-Phase 4 Baseline)

**Inspection Method:** Direct static source audit across every Next.js route (`app/**/page.tsx`), shared UI components (`components/ui/*.tsx`), global design tokens (`app/globals.css`, `app/layout.tsx`), backend API serializers/views (`imaging_service/`, `knowledge_service/`), and verified Vitest + Next.js build runs.  
**Browser Tooling Note:** Chrome DevTools MCP could not attach (`DevToolsActivePort` absent in environment) and no Playwright binary is installed locally (`node_modules/.bin/playwright.cmd` = `False`). Visual baseline screenshots were therefore unavailable via headless Chrome; UI states and layout contracts are verified through source inspection, SSR HTML compilation checks, and React Testing Library DOM tests, and documented transparently without fabricating screenshots.

---

## 1. Audited Routes & Components Inventory

| Route / Component | File Path | Observed Baseline Issues | Severity |
|---|---|---|---|
| **Theme & Layout** | `xraysetu/app/layout.tsx`, `app/globals.css`, `components/ui/ThemeToggle.tsx` | `ThemeToggle.tsx` returns `null` and forces dark mode in `localStorage`; lacks clinician Daylight (Light) / Reading-Room (Dark) toggle; hardcoded `gray-*` override hacks in `globals.css`. | **High** |
| **Landing Page** | `xraysetu/app/page.tsx` | Contains unverified marketing claims (`"trained on thousands of expertly labeled chest X-rays... unparalleled precision"`, `"growing number of healthcare professionals"`), rocket emoji (`🚀`), decorative stock `/ai_image.jpg` with cyan glow box; lacks problem/solution structure, architecture overview, interactive workstation preview, and interactive demo access. | **High** |
| **About Page** | `xraysetu/app/about/page.tsx` | Animated `purple`/`pink`/`yellow` `blur-3xl animate-blob` background gradients, `rounded-3xl`, glassmorphism (`backdrop-blur-md`), generic marketing language (`"revolutionizing clinical diagnostics"`). | **Medium** |
| **Navigation** | `xraysetu/components/ui/Navbar.tsx` | Flat top navbar with no collapsible workstation sidebar, no breadcrumbs, no user role menu, no theme toggle, no case search, and missing `/demo` entry. | **High** |
| **Result Workspace** | `xraysetu/app/result/page.tsx` | Single long vertical stack of 12+ cards (~650+ lines) instead of a scan-first 3-panel radiology workstation; lacks collapsible sidebars, resizable/focus mode, persistent layout preferences, side-by-side longitudinal scan comparison, and side-by-side AI vs. clinician disagreement comparison view. | **High** |
| **Image Viewer** | `xraysetu/components/ui/HeatmapViewer.tsx` | Supports zoom, pan, contrast, opacity, method tabs, side-by-side overlay toggle, and annotations; missing **brightness control**, **pixel inversion toggle**, **fit-to-viewport**, **true fullscreen**, and **keyboard shortcuts** (`+`, `-`, `I`, `H`, `S`, `R`, `F`). | **High** |
| **Scan Upload** | `xraysetu/app/analyze/page.tsx`, `components/ui/ImageUploader.tsx` | 4-step wizard uses legacy `bg-white dark:bg-gray-800` surfaces; submit button shows simple spinner without honest processing stage tracker or quality-failure return/retry recovery flow; lacks optional DICOM inspection disclosure. | **Medium** |
| **Copilot & Evidence** | `components/ui/ClinicalCopilot.tsx`, `FindingEvidenceExplorer.tsx` | Copilot supports backend turns (`POST /api/analyses/<id>/copilot`), but lacks copy-response button, conversation reset/clear UI control, search-within-citations, expandable passage inspector, and evidence-type filter in `FindingEvidenceExplorer.tsx`. | **Medium** |
| **Review Queue & Case Library** | `xraysetu/app/review-queue/page.tsx` | Supports backend filtering & assignment notes, but lacks text search, sort selector, model-version filter, pagination controls, CSV/JSON case export, and quick category tabs (`Pending`, `Uncertain`, `Quality Failed`, `Disagreements`, `Additional Review`). | **Medium** |
| **Research Analytics** | `xraysetu/app/evaluation/page.tsx` | Shows active model metadata, runtime telemetry, system benchmark, and CSV evaluation curves; lacks live RAG evaluation summary integration, review/disagreement completion metrics, and explicit **Phase 5 Human-AI Evaluation Pending** banner. | **Medium** |
| **Demo Mode & Longitudinal Comparison** | *(Missing)* | No dedicated `/demo` interactive multi-scenario judge sandbox and no longitudinal scan comparison workspace on `/result` or `/compare`. | **High** |

---

## 2. Prioritized Remediation Scope

1. **Design System First**: Semantic light/dark CSS variables (`--bg-canvas`, `--bg-surface`, `--bg-elevated`, `--text-primary`, `--accent-clinical`, `--status-safe`, `--status-warn`, `--status-danger`, `--border-subtle`), restrained crisp `1px` borders, compact healthcare typography (`Inter` + monospace telemetry), accessible contrast, skeleton/empty/error primitives, and real persisted `ThemeToggle`.
2. **App Shell & Workflow Navigation**: Responsive collapsible sidebar + top utility bar (breadcrumbs, quick case search, theme switcher, role badge, logout), organizing Overview, Clinical Workspace, Analyze Scan, Longitudinal Compare, Review Queue & Case Library, Knowledge Base, Research Analytics, Interactive Demo, and About/Safety.
3. **Three-Panel Radiology Workstation (`/result`)**:
   - **Left Panel (Collapsible)**: Case ID, scan metadata, clinical context, quality/review state, audit summary, history count.
   - **Center Panel**: Upgraded `HeatmapViewer` with Brightness, Contrast, Invert, Fit-to-Viewport, Fullscreen, Opacity, Grad-CAM/Grad-CAM++/Occlusion/IG switcher, Side-by-Side view, and Keyboard Shortcuts legend + persistent attribution limitation notice.
   - **Right Panel (Collapsible + Focus Mode)**: Pinned Safety Warning Header (always visible regardless of collapse state!), Adaptive Mode Tabs (`Focused`, `Detailed`, `Teaching`, `Specialist`), Findings + Uncertainty/Abstention, Evidence Explorer, Case Copilot, HITL State Machine & Side-by-Side AI-vs-Clinician Disagreement Comparison, Decision Replay Timeline, and Restricted MCP Inspector.
4. **Complete Workflow Polish**: Honest multi-stage upload tracker (`/analyze`), Longitudinal Scan Comparison (current vs prior persisted scan with synced zoom toggle + metadata table + explicit non-diagnostic visual comparison banner), Interactive Hackathon Demo Sandbox (`/demo` covering all 8 isolated synthetic scenarios), Case Library search/pagination/export (`/review-queue`), and safe pure-TypeScript read-only DICOM Part-10 metadata inspection in `ImageUploader` (never claiming PACS connectivity or unsupported transfer syntaxes).
