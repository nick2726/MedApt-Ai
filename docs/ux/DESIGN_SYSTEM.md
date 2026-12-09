# MedAdapt AI Design System — Phase 4 Specification

## 1. Visual Identity & Theme Tokens

MedAdapt AI uses a restrained clinical workstation palette defined via CSS custom properties in [`xraysetu/app/globals.css`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/app/globals.css) supporting both **Clinical Daylight (Light)** (`:root`) and **Reading-Room (Dark)** (`html.dark`) themes, controlled interactively by [`ThemeToggle.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/components/ui/ThemeToggle.tsx) (`localStorage('theme')`) and initialized pre-paint in [`layout.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/app/layout.tsx).

| Token | Clinical Daylight (`:root`) | Reading-Room (`html.dark`) | Semantic Purpose |
|---|---|---|---|
| `--background` | `#f4f7fb` | `#060e18` | Canvas background behind panels |
| `--foreground` | `#0f172a` | `#f1f5f9` | Primary clinical copy and headings |
| `--surface` | `#ffffff` | `#0c1726` | Card and drawer background (`1px` border) |
| `--surface-raised` | `#f8fafc` | `#112136` | Elevated workstation bars & secondary action surface |
| `--surface-muted` | `#eef3f9` | `#162941` | Input fields, telemetry cells, subtle tiles |
| `--border` | `#d5dfec` | `#223852` | Restrained `1px` structural border |
| `--text-muted` | `#475569` | `#a6b7ca` | Secondary labels and helper text |
| `--text-subtle` | `#64748b` | `#7f94ab` | Timestamps and ancillary metadata |
| `--brand` | `#0369a1` | `#38bdf8` | Active tabs, eyebrow labels, focus indicators |
| `--brand-strong` | `#0284c7` | `#0284c7` | Primary interactive button fill (`#ffffff` foreground) |
| `--focus` | `#0284c7` | `#7dd3fc` | `2px` `:focus-visible` keyboard ring |
| `--danger` / `--danger-bg` | `#b91c1c` / `#fef2f2` | `#fca5a5` / `rgba(127, 29, 29, 0.25)` | Quality failures, guardrails blocked, high risk |
| `--warn` / `--warn-bg` | `#b45309` / `#fffbeb` | `#fcd34d` / `rgba(120, 53, 15, 0.25)` | Uncertainty abstentions, research notices, pending review |
| `--success` / `--success-bg` | `#047857` / `#ecfdf5` | `#6ee7b7` / `rgba(6, 78, 59, 0.25)` | Passed quality gate, verified audit chain |

> [!NOTE]
> Notice that `.field-control`, `.primary-action`, `.secondary-action`, `.surface-card`, `.surface-elevated`, `.eyebrow`, `.muted-copy`, and `.tabular-nums` in `globals.css` ensure numeric telemetry, latencies, and model scores align cleanly without layout jitter.

## 2. Typography & Information Hierarchy

- **Font Stack**: `Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` (`15px` base body, `1.55` line height), paired with `font-mono` (`font-variant-numeric: tabular-nums`) for case UUIDs, checksum SHA-256 digests, model scores, latencies, and audit sequence IDs.
- **Hierarchy Tiers**:
  1. **Eyebrow (`11px`, uppercase, tracking `0.14em`)**: Section category cue.
  2. **Page Heading (`h1`, `text-2xl sm:text-3xl font-bold`)**: Primary route identity.
  3. **Panel Heading (`h2`, `text-lg font-semibold`)**: Bounded workstation group (`Active Model Provenance`, `Decision replay timeline`).
  4. **Telemetry Card**: Muted field label (`text-xs muted-copy`) over high-contrast `.tabular-nums` value.

## 3. Anti-Pattern Removals Completed in Phase 4

- Removed decorative animated gradient blobs (`animate-blob`), glassmorphic marketing cards, and hype language (`"revolutionize your workflow? 🚀"`, `"trained on thousands... unparalleled precision"`) from [`app/page.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/app/page.tsx) and [`app/about/page.tsx`](file:///D:/Techgium/Xray-Setu-master/Xray-Setu-master/xraysetu/app/about/page.tsx).
- Replaced silent no-op `ThemeToggle.tsx` with a real dual-theme toggle persisted across sessions.
- Replaced long single-column stacking on `/result` with a scan-first three-panel workstation layout and bounded card elevation (`--shadow-card`).
