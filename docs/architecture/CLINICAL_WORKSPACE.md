# MedAdapt AI Clinical Imaging Workstation — Architecture & Controls

The clinical review workstation at [`xraysetu/app/result/page.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/app/result/page.tsx) separates raw AI inference signals, spatial visual attribution, context-adapted explanations, RAG evidence citations, and human-in-the-loop governance into distinct boundaries.

## 1. Three-Panel Layout & Persistence

- **Left Panel (Collapsible Case Info & Context Sidebar)**:
  - Displays Case ID, status, quality state badge, audit integrity verification (`Audit chain: Verified` from `GET /api/analyses/<id>/audit-verify`), history event count, and explicit `Clinical Context` / `Assistance Preferences` controls.
- **Center Viewport (`Single study` vs. `Longitudinal compare` tabs)**:
  - `Single study` renders [`HeatmapViewer.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/components/ui/HeatmapViewer.tsx).
  - `Longitudinal compare` renders [`LongitudinalComparePanel.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/components/ui/LongitudinalComparePanel.tsx), fetching persisted prior cases from `GET /api/review-queue?limit=20` and `GET /api/analyses/<id>` with synced/independent zoom (`100%–300%`) and contrast (`60%–180%`) sliders plus explicit **Visual & Metadata Comparison Only** disclosure (raw images from past sessions are not stored server-side for privacy, so metadata and session previews are compared clearly).
- **Right Panel (Collapsible + Three Width Presets + Focus Scan Mode)**:
  - Width toggles (`compact`, `standard`, `wide`) and left/right collapse states persist in `localStorage('medadapt_workstation_prefs')`.
  - **Pinned Safety Banner**: Research prototype status (`not a medical device`) and active `Indeterminate / Abstention` warnings stay visible even when sidebars collapse or assistance modes switch.

## 2. Radiograph Viewer Controls (`HeatmapViewer.tsx`)

| Control | Range / Options | Keyboard Shortcut | Radiologist Safeguard |
|---|---|---|---|
| **Zoom & Pan** | `100%–400%` (`±25%` buttons, wheel zoom, pointer drag) | `+` / `=`, `-` | Spatial boxes remain aligned relative to zoomed image frame |
| **Fit / Reset** | `Fit to viewport` (`100%`, center pan) / `Reset viewer` | `F` (Fit), `R` or `0` (Reset) | Restores zoom, brightness, contrast, and polarity |
| **Brightness & Contrast** | `60%–180%` CSS filter windowing | Sliders in controls drawer | Applied only to radiograph `<img>`; false-color heatmap overlay remains uninverted |
| **Invert Polarity** | Toggles `invert(1)` on the X-ray `<img>` | `I` | Toggle state reflected via `aria-pressed` |
| **Attribution Overlay & Split** | Toggle heatmap (`0–100%` opacity) or `Side-by-side comparison` | `H` (Overlay), `S` (Split) | Model-supplied layers only (`Grad-CAM`, `Grad-CAM++`, `Occlusion sensitivity`) — never synthesized client-side |
| **Fullscreen & Regions** | Native Fullscreen API with fixed viewport CSS fallback; drawable local boxes | Viewer toolbar buttons | Attribution limitation banner warns coarse spatial saliency is not segmentation |

## 3. Adaptive Mode Switching & Immutable Audit

Switching between `Focused review`, `Detailed review`, `Teaching`, and `Specialist review` calls `POST /api/analyses/<id>/adapt-mode`. Underlying classifier `rawScore`, `uncertainty` metrics, and `abstained` flags remain invariant while explanation structure, terminology glossaries, and evidence ordering adapt cleanly.

Clinician review actions (`POST /api/analyses/<id>/actions`) and structured Doctor–AI Disagreement records (`POST /api/analyses/<id>/disagreements`) appear side-by-side with the **Original AI Output** card and append chronologically into [`DecisionReplayPanel.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/components/ui/DecisionReplayPanel.tsx) (`GET /api/analyses/<id>/replay` + `Export JSON`).
