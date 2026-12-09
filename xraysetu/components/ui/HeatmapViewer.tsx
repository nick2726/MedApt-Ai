'use client';

import { useRef, useState } from 'react';
import {
  Columns2,
  Contrast,
  Eye,
  EyeOff,
  Info,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer2,
  Move,
  PenLine,
  Plus,
  RotateCcw,
  Scan,
  SlidersHorizontal,
  Sun,
  Trash2,
} from 'lucide-react';
import { HeatmapRegion } from '@/types';

export interface AttributionArtifact {
  label: string;
  description?: string;
  heatmapUrl: string;
}

interface HeatmapViewerProps {
  originalImageUrl: string;
  heatmapUrl?: string;
  artifacts?: Record<string, AttributionArtifact>;
  modelLayer?: string;
  modelVersion?: string;
  sanityCheck?: {
    passed?: boolean;
    top10Concentration?: number;
    methodAgreementCosine?: number | null;
  };
  limitations?: string[];
  regions?: HeatmapRegion[];
  className?: string;
  onRegionSelect?: (region: HeatmapRegion, index: number) => void;
}

type Point = { x: number; y: number };
type Annotation = { id: number; left: number; top: number; width: number; height: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function regionPercent(value: number): number {
  return value <= 1 ? value * 100 : value;
}

function normaliseRectangle(start: Point, end: Point, width: number, height: number) {
  const left = Math.min(start.x, end.x);
  const top = Math.min(start.y, end.y);
  return {
    left: (left / width) * 100,
    top: (top / height) * 100,
    width: (Math.abs(end.x - start.x) / width) * 100,
    height: (Math.abs(end.y - start.y) / height) * 100,
  };
}

const HeatmapViewer: React.FC<HeatmapViewerProps> = ({
  originalImageUrl,
  heatmapUrl,
  artifacts,
  modelLayer,
  modelVersion,
  sanityCheck,
  limitations = [],
  regions = [],
  className = '',
  onRegionSelect,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [sideBySide, setSideBySide] = useState(false);
  const [selectedMethod, setSelectedMethod] = useState<string>('grad_cam');
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [opacity, setOpacity] = useState(70);
  const [contrast, setContrast] = useState(100);
  const [brightness, setBrightness] = useState(100);
  const [inverted, setInverted] = useState(false);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [showControls, setShowControls] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [naturalDims, setNaturalDims] = useState<{ w: number; h: number } | null>(null);
  const [annotationMode, setAnnotationMode] = useState(false);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [draft, setDraft] = useState<{ start: Point; current: Point } | null>(null);
  const [drag, setDrag] = useState<{ start: Point; origin: Point } | null>(null);

  const methodKeys = artifacts ? Object.keys(artifacts) : [];
  const activeArtifact = artifacts && (artifacts[selectedMethod] ?? artifacts[methodKeys[0]]);
  const activeHeatmapUrl = activeArtifact?.heatmapUrl || heatmapUrl;
  const hasHeatmap = Boolean(activeHeatmapUrl);
  const hasRegions = regions.length > 0;
  const imageFilter = `brightness(${brightness}%) contrast(${contrast}%) ${inverted ? 'invert(1)' : ''}`.trim();

  const pointFromEvent = (event: React.PointerEvent<HTMLDivElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const fitToViewport = () => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  };

  const resetView = () => {
    setScale(1);
    setPan({ x: 0, y: 0 });
    setContrast(100);
    setBrightness(100);
    setInverted(false);
  };

  const toggleFullscreen = async () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    try {
      if (next && viewportRef.current?.requestFullscreen && !document.fullscreenElement) {
        await viewportRef.current.requestFullscreen();
      } else if (!next && document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      /* CSS fullscreen fallback remains active */
    }
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = pointFromEvent(event);
    if (annotationMode) {
      setDraft({ start: point, current: point });
      return;
    }
    setDrag({ start: point, origin: pan });
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const point = pointFromEvent(event);
    if (draft) {
      setDraft((current) => (current ? { ...current, current: point } : current));
      return;
    }
    if (drag) {
      setPan({
        x: drag.origin.x + point.x - drag.start.x,
        y: drag.origin.y + point.y - drag.start.y,
      });
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (draft && viewportRef.current) {
      const rect = viewportRef.current.getBoundingClientRect();
      const next = normaliseRectangle(draft.start, draft.current, rect.width, rect.height);
      if (next.width >= 2 && next.height >= 2) {
        setAnnotations((current) => [...current, { ...next, id: Date.now() }]);
      }
      setDraft(null);
    }
    setDrag(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    setScale((current) => clamp(current + (event.deltaY < 0 ? 0.1 : -0.1), 1, 4));
  };

  const zoom = (amount: number) => setScale((current) => clamp(current + amount, 1, 4));

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const k = event.key.toLowerCase();
    if (k === '+' || k === '=') {
      event.preventDefault();
      zoom(0.25);
    } else if (k === '-') {
      event.preventDefault();
      zoom(-0.25);
    } else if (k === 'i') {
      event.preventDefault();
      setInverted((v) => !v);
    } else if (k === 'h' && hasHeatmap) {
      event.preventDefault();
      setShowHeatmap((v) => !v);
    } else if (k === 's' && hasHeatmap) {
      event.preventDefault();
      setSideBySide((v) => !v);
    } else if (k === 'f') {
      event.preventDefault();
      fitToViewport();
    } else if (k === 'r' || k === '0') {
      event.preventDefault();
      resetView();
    }
  };

  return (
    <div className="space-y-3">
      {hasHeatmap && (methodKeys.length > 1 || modelLayer || modelVersion) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-200">
          <div className="flex flex-wrap items-center gap-1.5">
            {methodKeys.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedMethod(key)}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  (activeArtifact && artifacts?.[key] === activeArtifact)
                    ? 'bg-cyan-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {artifacts?.[key].label ?? key}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-slate-400">
            {modelLayer && <span>Layer: <strong className="text-slate-200">{modelLayer}</strong></span>}
            {modelVersion && <span>Model: <strong className="text-slate-200">{modelVersion}</strong></span>}
            {typeof sanityCheck?.methodAgreementCosine === 'number' && (
              <span className="rounded bg-slate-800 px-2 py-0.5 text-cyan-200">
                Agreement: {(sanityCheck.methodAgreementCosine * 100).toFixed(0)}%
              </span>
            )}
          </div>
        </div>
      )}

      {sideBySide && hasHeatmap ? (
        <div className={`grid gap-3 sm:grid-cols-2 ${className}`}>
          <div className="relative overflow-hidden rounded-xl border border-slate-700 bg-slate-950 aspect-square">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={originalImageUrl} alt="Original chest X-ray" className="h-full w-full object-contain" style={{ filter: imageFilter }} />
            <span className="absolute left-2 top-2 rounded bg-slate-950/85 px-2 py-1 text-xs font-semibold text-slate-100">Original scan</span>
            <button type="button" onClick={() => setSideBySide(false)} className="absolute right-2 top-2 inline-flex items-center gap-1 rounded bg-slate-950/85 px-2 py-1 text-xs text-cyan-200 hover:bg-slate-800">
              <Layers className="h-3.5 w-3.5" />Overlay view
            </button>
          </div>
          <div className="relative overflow-hidden rounded-xl border border-slate-700 bg-slate-950 aspect-square">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={originalImageUrl} alt="Uploaded chest X-ray" className="h-full w-full object-contain" style={{ filter: imageFilter }} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={activeHeatmapUrl} alt="Model-provided localization" className="pointer-events-none absolute inset-0 h-full w-full object-contain" style={{ opacity: opacity / 100 }} />
            <span className="absolute left-2 top-2 rounded bg-slate-950/85 px-2 py-1 text-xs font-semibold text-cyan-200">{activeArtifact?.label ?? 'Attribution'}</span>
          </div>
        </div>
      ) : (
        <div className={`relative overflow-hidden rounded-xl border border-slate-700 bg-slate-950 ${isFullscreen ? 'fixed inset-4 z-50 aspect-auto' : className}`}>
          <div
            ref={viewportRef}
            tabIndex={0}
            onKeyDown={handleKeyDown}
            className={`relative h-full min-h-80 w-full overflow-hidden select-none focus:outline-none ${annotationMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            role="application"
            aria-label="Interactive chest X-ray viewer"
          >
            <div
              className="absolute inset-0"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
                transformOrigin: 'center center',
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={originalImageUrl}
                alt="Uploaded chest X-ray"
                className="h-full w-full object-contain"
                style={{ filter: imageFilter }}
                draggable={false}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth && img.naturalHeight) {
                    setNaturalDims({ w: img.naturalWidth, h: img.naturalHeight });
                  }
                }}
              />

              {hasHeatmap && showHeatmap && (
                <div className="pointer-events-none absolute inset-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeHeatmapUrl}
                    alt="Model-provided localization"
                    className="h-full w-full object-contain"
                    style={{ opacity: opacity / 100 }}
                    draggable={false}
                  />
                </div>
              )}

              {showAnnotations && hasRegions && regions.map((region, index) => (
                <button
                  key={`model-region-${index}`}
                  type="button"
                  className="absolute z-10 border-2 border-cyan-300 bg-cyan-300/10 shadow-[0_0_0_1px_rgba(8,47,73,0.8)]"
                  style={{
                    left: `${regionPercent(region.x)}%`,
                    top: `${regionPercent(region.y)}%`,
                    width: `${regionPercent(region.width)}%`,
                    height: `${regionPercent(region.height)}%`,
                  }}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => onRegionSelect?.(region, index)}
                  aria-label={`Inspect model localization region ${index + 1}`}
                >
                  <span className="absolute -top-6 left-0 whitespace-nowrap rounded bg-slate-950/90 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-100">
                    Model region {index + 1}
                  </span>
                </button>
              ))}

              {showAnnotations && annotations.map((annotation, index) => (
                <div
                  key={annotation.id}
                  className="pointer-events-none absolute z-20 border-2 border-amber-300 bg-amber-300/10"
                  style={{
                    left: `${annotation.left}%`,
                    top: `${annotation.top}%`,
                    width: `${annotation.width}%`,
                    height: `${annotation.height}%`,
                  }}
                >
                  <span className="absolute -top-6 left-0 whitespace-nowrap rounded bg-slate-950/90 px-1.5 py-0.5 text-[10px] font-semibold text-amber-100">
                    My annotation {index + 1}
                  </span>
                </div>
              ))}

              {draft && viewportRef.current && (() => {
                const rect = viewportRef.current.getBoundingClientRect();
                const preview = normaliseRectangle(draft.start, draft.current, rect.width, rect.height);
                return (
                  <div
                    className="pointer-events-none absolute z-30 border-2 border-dashed border-amber-200 bg-amber-300/10"
                    style={{ left: `${preview.left}%`, top: `${preview.top}%`, width: `${preview.width}%`, height: `${preview.height}%` }}
                  />
                );
              })()}
            </div>

            <div className="absolute left-3 top-3 flex items-center gap-1 rounded-xl border border-slate-600/80 bg-slate-950/85 p-1.5 text-white shadow-lg backdrop-blur">
              <button type="button" onClick={() => zoom(0.25)} className="rounded-lg p-1.5 hover:bg-slate-800" aria-label="Zoom in"><Plus className="h-4 w-4" /></button>
              <button type="button" onClick={() => zoom(-0.25)} className="rounded-lg p-1.5 hover:bg-slate-800" aria-label="Zoom out"><Minus className="h-4 w-4" /></button>
              <span className="min-w-11 text-center text-xs font-semibold tabular-nums text-slate-200">{Math.round(scale * 100)}%</span>
              <button type="button" onClick={fitToViewport} className="rounded-lg p-1.5 hover:bg-slate-800" aria-label="Fit to viewport" title="Fit to viewport (F)"><Scan className="h-4 w-4" /></button>
              <button type="button" onClick={resetView} className="rounded-lg p-1.5 hover:bg-slate-800" aria-label="Reset viewer" title="Reset viewer (R)"><RotateCcw className="h-4 w-4" /></button>
            </div>

            <div className="absolute right-3 top-3 flex items-center gap-1 rounded-xl border border-slate-600/80 bg-slate-950/85 p-1.5 text-white shadow-lg backdrop-blur">
              <button type="button" onClick={() => setInverted((v) => !v)} aria-pressed={inverted} className={`rounded-lg p-1.5 hover:bg-slate-800 ${inverted ? 'bg-cyan-500/25 text-cyan-200' : ''}`} aria-label="Invert radiograph polarity" title="Invert polarity (I)">
                <Contrast className="h-4 w-4" />
              </button>
              {hasHeatmap && (
                <>
                  <button type="button" onClick={() => setSideBySide((s) => !s)} className="rounded-lg p-1.5 hover:bg-slate-800" aria-label="Side-by-side comparison" title="Split compare (S)">
                    <Columns2 className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={() => setShowHeatmap((visible) => !visible)} className="rounded-lg p-1.5 hover:bg-slate-800" aria-label={showHeatmap ? 'Hide model attribution' : 'Show model attribution'} title="Toggle heatmap (H)">
                    {showHeatmap ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </>
              )}
              <button type="button" onClick={() => setShowAnnotations((visible) => !visible)} className="rounded-lg p-1.5 hover:bg-slate-800" aria-label={showAnnotations ? 'Hide annotations' : 'Show annotations'}>
                {showAnnotations ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
              <button type="button" onClick={() => setAnnotationMode((active) => !active)} className={`rounded-lg p-1.5 hover:bg-slate-800 ${annotationMode ? 'bg-amber-400/20 text-amber-200' : ''}`} aria-pressed={annotationMode} aria-label={annotationMode ? 'Stop drawing annotations' : 'Draw annotation'}>
                <PenLine className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => setShowControls((visible) => !visible)} className="rounded-lg p-1.5 hover:bg-slate-800" aria-label="Show viewer controls">
                <SlidersHorizontal className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => void toggleFullscreen()} className="rounded-lg p-1.5 hover:bg-slate-800" aria-label={isFullscreen ? 'Exit fullscreen viewer' : 'Fullscreen viewer'}>
                {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
            </div>

            {showControls && (
              <div className="absolute bottom-3 left-3 right-3 rounded-xl border border-slate-600/80 bg-slate-950/90 p-3 text-xs text-slate-200 shadow-lg backdrop-blur">
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="flex items-center gap-2">
                    <Sun className="h-4 w-4 text-cyan-300" />
                    <span className="w-24 font-medium">Bright {brightness}%</span>
                    <input type="range" min="60" max="180" value={brightness} onChange={(event) => setBrightness(Number(event.target.value))} className="min-w-0 flex-1 accent-cyan-400" aria-label="Image brightness" />
                  </label>
                  <label className="flex items-center gap-2">
                    <Contrast className="h-4 w-4 text-cyan-300" />
                    <span className="w-24 font-medium">Contrast {contrast}%</span>
                    <input type="range" min="60" max="180" value={contrast} onChange={(event) => setContrast(Number(event.target.value))} className="min-w-0 flex-1 accent-cyan-400" aria-label="Image contrast" />
                  </label>
                  {hasHeatmap && (
                    <label className="flex items-center gap-2">
                      <Eye className="h-4 w-4 text-cyan-300" />
                      <span className="w-24 font-medium">Attribution {opacity}%</span>
                      <input type="range" min="0" max="100" value={opacity} onChange={(event) => setOpacity(Number(event.target.value))} className="min-w-0 flex-1 accent-cyan-400" aria-label="Model attribution opacity" />
                    </label>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3 text-slate-400">
                  <span className="inline-flex items-center gap-1"><Move className="h-3.5 w-3.5" />Drag pan</span>
                  <span className="inline-flex items-center gap-1"><MousePointer2 className="h-3.5 w-3.5" />Scroll zoom</span>
                  <span>Keys: +/- Zoom · I Invert · H Overlay · S Split · F Fit · R Reset</span>
                  {annotations.length > 0 && (
                    <button type="button" onClick={() => setAnnotations([])} className="inline-flex items-center gap-1 text-amber-200 hover:text-amber-100"><Trash2 className="h-3.5 w-3.5" />Clear my annotations</button>
                  )}
                </div>
              </div>
            )}
          </div>

          {!hasHeatmap && (
            <div className="absolute inset-x-3 bottom-3 rounded-md bg-slate-950/85 px-3 py-2 text-center text-xs text-slate-200">
              Localization unavailable — no model-provided attribution overlay was returned.
            </div>
          )}
          {hasHeatmap && !showHeatmap && (
            <div className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-slate-950/85 px-3 py-2 text-xs text-slate-200">
              Model attribution hidden
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-1.5 text-[11px] text-slate-300">
        <span>
          {naturalDims ? `Viewport source: ${naturalDims.w}×${naturalDims.h} px` : 'Chest radiograph viewport'} · Polarity: {inverted ? 'Inverted' : 'Standard'} · Bright {brightness}% / Contrast {contrast}%
        </span>
        <span className="text-slate-400">Shortcuts: +/- Zoom · I Invert · F Fit · R Reset</span>
      </div>

      {hasHeatmap && (
        <div className="flex items-start gap-2 rounded-lg border border-slate-700 bg-slate-900/60 p-2.5 text-xs text-slate-300">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" />
          <div>
            <span>{activeArtifact?.description || 'Model-derived attribution overlay.'} </span>
            <span>{limitations[0] || 'Attribution heatmaps are exploratory pixel-sensitivity visualizations, not validated lesion boundaries or segmentation masks.'}</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default HeatmapViewer;
