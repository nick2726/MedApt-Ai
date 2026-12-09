# Accessibility Verification Report — MedAdapt AI Phase 4

**Standard Targeted:** WCAG 2.1 Level AA  
**Verification Scope:** Static semantic HTML & ARIA code inspection across `xraysetu/`, verified React Testing Library role/label queries (`@testing-library/react` across `27` test files), and CSS token evaluation. *(Live headless Chrome axe-core audits were not executed because Chrome DevTools MCP and Playwright were unavailable in this environment.)*

---

## 1. Implemented Accessibility Controls

1. **Skip-to-Main Navigation & Landmarks ([`AppShell.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/components/layout/AppShell.tsx))**:
   - Keyboard-reachable `<a href="#main-content" className="sr-only focus:not-sr-only ...">Skip to main content</a>` bypasses the collapsible sidebar and top utility bar.
   - Distinct `<aside aria-label="Primary application navigation">`, `<header>`, `<nav aria-label="Breadcrumb">`, `<main id="main-content">`, and `<Footer />`.
   - Mobile drawer exposes `role="dialog"`, `aria-modal="true"`, `aria-label="Mobile navigation"`, and a dedicated close button (`aria-label="Close navigation menu"`).

2. **Keyboard Accessibility & Focus Management ([`globals.css`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/app/globals.css), [`HeatmapViewer.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/components/ui/HeatmapViewer.tsx))**:
   - Global `:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }` prevents focus disappearance on keyboard navigation.
   - Interactive radiograph viewport (`role="application"`, `aria-label="Interactive chest X-ray viewer"`, `tabIndex={0}`) supports `+`/`=` (Zoom in), `-` (Zoom out), `I` (Invert polarity), `H` (Toggle heatmap), `S` (Side-by-side comparison), `F` (Fit to viewport), and `R`/`0` (Reset view).

3. **ARIA Roles, Live Regions & Toggle States**:
   - Mode selectors (`/page.tsx`, `/result`, `/demo`) implement `role="tablist"`, `role="tab"`, `aria-selected`, and `role="tabpanel"`.
   - Collapsible workstation panels (`CollapsiblePanelSection`, sidebar toggle) expose `aria-expanded` or explicit toggle `aria-label` values.
   - Polarity inversion and drawing tools expose `aria-pressed={...}`.
   - Async status banners, guardrail alerts, and submission errors use `role="status"` / `role="alert"` and `aria-live="polite"`.
   - All decorative Lucide icons carry `aria-hidden="true"`.

4. **Motion & Visual Contrast**:
   - Global `@media (prefers-reduced-motion: reduce)` rule in `globals.css` collapses CSS transitions and animations (`0.01ms`) and enforces `scroll-behavior: auto`.
   - Verified light (`#f4f7fb` canvas, `#ffffff` surface, `#0f172a` text, `#0369a1` brand) and dark (`#060e18` canvas, `#0c1726` surface, `#f1f5f9` text, `#38bdf8` brand) token contrast exceeds `4.5:1` for body copy.

---

## 2. Known Remaining Gaps

- Automated browser axe-core / Lighthouse runtime audits remain pending until Chrome DevTools or Playwright is installed locally.
- Zoomed/drag-pan interactions on `HeatmapViewer` rely primarily on keyboard zoom/fit/reset and pointer drag rather than arrow-key spatial panning inside the viewport.
