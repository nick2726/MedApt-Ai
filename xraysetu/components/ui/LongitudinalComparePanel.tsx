'use client';

import { useEffect, useState } from 'react';
import { Columns2, Contrast, Link2, Minus, Plus, RotateCcw } from 'lucide-react';
import { NormalizedAnalysisResult, ReviewQueueItem, ReviewQueueResponse } from '@/types';
import { apiRequest } from '@/utils/apiClient';
import { normalizeAnalysisResult } from '@/utils/analysisAdapter';

interface LongitudinalComparePanelProps {
  currentResult: NormalizedAnalysisResult;
  currentImageUrl: string;
}

export default function LongitudinalComparePanel({
  currentResult,
  currentImageUrl,
}: LongitudinalComparePanelProps) {
  const currentId = typeof currentResult.raw?.analysisId === 'string' ? currentResult.raw.analysisId : '';
  const [candidates, setCandidates] = useState<ReviewQueueItem[]>([]);
  const [selectedPriorId, setSelectedPriorId] = useState('');
  const [priorResult, setPriorResult] = useState<NormalizedAnalysisResult | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingPrior, setLoadingPrior] = useState(false);

  const [syncControls, setSyncControls] = useState(true);
  const [zoomCurrent, setZoomCurrent] = useState(1);
  const [zoomPrior, setZoomPrior] = useState(1);
  const [contrastCurrent, setContrastCurrent] = useState(100);
  const [contrastPrior, setContrastPrior] = useState(100);
  const [showOverlay, setShowOverlay] = useState(false);

  useEffect(() => {
    if (!currentId) return;
    let active = true;
    setLoadingList(true);
    void apiRequest<ReviewQueueResponse>({
      endpoint: '/api/review-queue?limit=20',
      method: 'GET',
      requiresAuth: true,
      retries: 0,
    }).then((res) => {
      if (!active) return;
      setLoadingList(false);
      if (!res.error && res.data?.results) {
        const others = res.data.results.filter((item) => item.id !== currentId);
        setCandidates(others);
        if (others[0]) setSelectedPriorId(others[0].id);
      }
    });
    return () => {
      active = false;
    };
  }, [currentId]);

  useEffect(() => {
    if (!selectedPriorId) {
      setPriorResult(null);
      return;
    }
    let active = true;
    setLoadingPrior(true);
    void apiRequest<Record<string, any>>({
      endpoint: `/api/analyses/${selectedPriorId}`,
      method: 'GET',
      requiresAuth: true,
      retries: 0,
    }).then((res) => {
      if (!active) return;
      setLoadingPrior(false);
      if (!res.error && res.data) {
        setPriorResult(normalizeAnalysisResult(res.data));
      }
    });
    return () => {
      active = false;
    };
  }, [selectedPriorId]);

  const adjustZoom = (target: 'current' | 'prior', delta: number) => {
    const clampZ = (z: number) => Math.min(3, Math.max(1, Number((z + delta).toFixed(2))));
    if (syncControls) {
      setZoomCurrent((z) => clampZ(z));
      setZoomPrior((z) => clampZ(z));
    } else if (target === 'current') {
      setZoomCurrent((z) => clampZ(z));
    } else {
      setZoomPrior((z) => clampZ(z));
    }
  };

  const handleContrast = (target: 'current' | 'prior', val: number) => {
    if (syncControls) {
      setContrastCurrent(val);
      setContrastPrior(val);
    } else if (target === 'current') {
      setContrastCurrent(val);
    } else {
      setContrastPrior(val);
    }
  };

  const resetCompare = () => {
    setZoomCurrent(1);
    setZoomPrior(1);
    setContrastCurrent(100);
    setContrastPrior(100);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-700/70 bg-amber-950/30 p-3 text-xs text-amber-100">
        <strong>Visual &amp; Metadata Comparison Only:</strong> No automated image registration or disease-progression calculation is performed. Compare scan dates, quality states, and raw scores independently.
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <Columns2 className="h-4 w-4 text-sky-400" />
          <label htmlFor="prior-study-select" className="font-semibold">Prior comparison study:</label>
          <select
            id="prior-study-select"
            value={selectedPriorId}
            onChange={(e) => setSelectedPriorId(e.target.value)}
            disabled={loadingList || candidates.length === 0}
            className="field-control w-auto py-1 text-xs"
          >
            {candidates.length === 0 ? (
              <option value="">No prior persisted cases available</option>
            ) : (
              candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id.slice(0, 8)} · {new Date(c.created_at).toLocaleDateString()} · {c.status}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 font-medium">
            <input type="checkbox" checked={syncControls} onChange={(e) => setSyncControls(e.target.checked)} />
            <Link2 className="h-3.5 w-3.5 text-sky-400" /> Sync zoom &amp; contrast
          </label>
          {currentResult.localization.heatmapUrl && (
            <label className="inline-flex items-center gap-1.5 font-medium">
              <input type="checkbox" checked={showOverlay} onChange={(e) => setShowOverlay(e.target.checked)} />
              Show attribution overlay
            </label>
          )}
          <button type="button" onClick={resetCompare} className="secondary-action px-2.5 py-1 text-xs">
            <RotateCcw className="mr-1 h-3 w-3" /> Reset
          </button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Current Study */}
        <div className="surface-card overflow-hidden p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <strong>Current Study ({currentId ? currentId.slice(0, 8) : 'Session'})</strong>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => adjustZoom('current', -0.25)} className="rounded border border-slate-700 p-1" aria-label="Zoom out current study"><Minus className="h-3 w-3" /></button>
              <span className="tabular-nums w-10 text-center">{Math.round(zoomCurrent * 100)}%</span>
              <button type="button" onClick={() => adjustZoom('current', 0.25)} className="rounded border border-slate-700 p-1" aria-label="Zoom in current study"><Plus className="h-3 w-3" /></button>
            </div>
          </div>
          <div className="relative aspect-square overflow-hidden rounded-lg bg-slate-950 border border-slate-800">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={currentImageUrl || '/placeholder-xray.png'}
              alt="Current chest X-ray"
              className="h-full w-full object-contain transition-transform"
              style={{ transform: `scale(${zoomCurrent})`, filter: `contrast(${contrastCurrent}%)` }}
            />
            {showOverlay && currentResult.localization.heatmapUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={currentResult.localization.heatmapUrl} alt="Current attribution" className="pointer-events-none absolute inset-0 h-full w-full object-contain opacity-65" />
            )}
          </div>
          <label className="flex items-center gap-2 text-xs">
            <Contrast className="h-3.5 w-3.5 text-sky-400" />
            <span>Contrast {contrastCurrent}%</span>
            <input type="range" min="60" max="180" value={contrastCurrent} onChange={(e) => handleContrast('current', Number(e.target.value))} className="flex-1 accent-sky-500" />
          </label>
        </div>

        {/* Prior Study */}
        <div className="surface-card overflow-hidden p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <strong>Prior Study ({selectedPriorId ? selectedPriorId.slice(0, 8) : 'None'})</strong>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => adjustZoom('prior', -0.25)} className="rounded border border-slate-700 p-1" aria-label="Zoom out prior study"><Minus className="h-3 w-3" /></button>
              <span className="tabular-nums w-10 text-center">{Math.round(zoomPrior * 100)}%</span>
              <button type="button" onClick={() => adjustZoom('prior', 0.25)} className="rounded border border-slate-700 p-1" aria-label="Zoom in prior study"><Plus className="h-3 w-3" /></button>
            </div>
          </div>
          <div className="relative aspect-square overflow-hidden rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center">
            {loadingPrior ? (
              <span className="text-xs text-slate-400">Loading prior study…</span>
            ) : priorResult ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src="/placeholder-xray.png"
                alt="Prior study placeholder radiograph"
                className="h-full w-full object-contain transition-transform"
                style={{ transform: `scale(${zoomPrior})`, filter: `contrast(${contrastPrior}%)` }}
              />
            ) : (
              <span className="px-4 text-center text-xs text-slate-400">
                Select a persisted prior case to compare metadata, quality, and timestamps (note: raw patient images are not retained server-side for privacy).
              </span>
            )}
          </div>
          <label className="flex items-center gap-2 text-xs">
            <Contrast className="h-3.5 w-3.5 text-sky-400" />
            <span>Contrast {contrastPrior}%</span>
            <input type="range" min="60" max="180" value={contrastPrior} onChange={(e) => handleContrast('prior', Number(e.target.value))} className="flex-1 accent-sky-500" />
          </label>
        </div>
      </div>

      {/* Metadata Comparison Table */}
      <div className="surface-card overflow-x-auto p-3">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--border)] muted-copy">
            <tr>
              <th className="py-2 pr-3">Attribute</th>
              <th className="py-2 pr-3">Current Study</th>
              <th className="py-2 pr-3">Prior Study</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)] tabular-nums">
            <tr>
              <td className="py-2 pr-3 font-medium">Quality Status</td>
              <td className="py-2 pr-3">{currentResult.qualityStatus.status}</td>
              <td className="py-2 pr-3">{priorResult?.qualityStatus.status || '—'}</td>
            </tr>
            <tr>
              <td className="py-2 pr-3 font-medium">Uncalibrated Raw Score</td>
              <td className="py-2 pr-3">{typeof currentResult.rawScore === 'number' ? currentResult.rawScore.toFixed(4) : '—'}</td>
              <td className="py-2 pr-3">{typeof priorResult?.rawScore === 'number' ? priorResult.rawScore.toFixed(4) : '—'}</td>
            </tr>
            <tr>
              <td className="py-2 pr-3 font-medium">Uncertainty Level</td>
              <td className="py-2 pr-3 capitalize">{currentResult.uncertainty?.uncertaintyLevel || '—'}</td>
              <td className="py-2 pr-3 capitalize">{priorResult?.uncertainty?.uncertaintyLevel || '—'}</td>
            </tr>
            <tr>
              <td className="py-2 pr-3 font-medium">Model Version</td>
              <td className="py-2 pr-3">{currentResult.modelVersion}</td>
              <td className="py-2 pr-3">{priorResult?.modelVersion || '—'}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
