'use client';

import { useState } from 'react';
import { ChevronDown, FileSearch, ShieldCheck } from 'lucide-react';
import { NormalizedAnalysisResult } from '@/types';

interface ExplainabilityPanelProps {
  result: NormalizedAnalysisResult;
}

function Detail({ title, children, defaultOpen = false }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-lg border border-slate-700 bg-slate-950/45">
      <button type="button" onClick={() => setOpen((current) => !current)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 p-3 text-left text-sm font-semibold text-slate-100 hover:bg-slate-900/60">
        {title}
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && <div className="border-t border-slate-700 p-3 text-sm leading-6 text-slate-300">{children}</div>}
    </div>
  );
}

export default function ExplainabilityPanel({ result }: ExplainabilityPanelProps) {
  return (
    <section className="mt-5 rounded-xl border border-cyan-800/70 bg-cyan-950/15 p-4" aria-labelledby="explainability-title">
      <div className="flex items-start gap-3">
        <FileSearch className="mt-0.5 h-5 w-5 shrink-0 text-cyan-300" aria-hidden="true" />
        <div>
          <p className="eyebrow mb-2">Module 5 · transparent provenance</p>
          <h3 id="explainability-title" className="text-lg font-semibold text-slate-100">Explainability and limits</h3>
          <p className="mt-1 text-sm leading-6 text-slate-300">This is a traceability view of returned inputs, outputs, and technical states. It is not a causal explanation of disease and does not replace independent image review.</p>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        <Detail title="Input and processing boundary" defaultOpen>
          <ul className="space-y-1">
            <li>Analysis status: <strong className="text-slate-100">{result.status.replace('_', ' ')}</strong></li>
            <li>Technical scan quality: <strong className="text-slate-100">{result.qualityStatus.status.replace('_', ' ')}</strong></li>
            <li>Clinical context was used only when returned in the normalized result; missing context is not filled in by the interface.</li>
          </ul>
        </Detail>

        <Detail title="Returned outputs and score meaning">
          <div className="space-y-3">
            {result.predictions.length > 0 ? result.predictions.map((prediction) => (
              <div key={`${prediction.source}-${prediction.label}`} className="rounded-md border border-slate-700 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-slate-100">{prediction.label}</strong><span>{(prediction.confidence * 100).toFixed(1)}%</span></div>
                <p className="mt-1 text-xs text-slate-400">{prediction.scoreType ?? 'Score type unspecified'} · {prediction.calibrated ? 'Explicitly calibrated' : 'Not calibrated'} · {prediction.source ?? 'Source unspecified'}</p>
              </div>
            )) : <p>No image-model prediction was returned.</p>}
            {result.clinicalHeuristicPredictions.length > 0 && <p className="text-xs text-amber-100">Clinical heuristic outputs are shown separately and must not be interpreted as calibrated model probabilities.</p>}
          </div>
        </Detail>

        <Detail title="Localization and attribution">
          <p>{result.localization.status === 'available' ? 'A model-provided localization overlay was returned and can be inspected in the viewer.' : 'No model-provided localization overlay was returned. The interface does not synthesize a heatmap or claim a location.'}</p>
        </Detail>

        <Detail title="Safety boundary">
          <ul className="space-y-1">
            <li>Evidence status: <strong className="text-slate-100">{result.evidence.status}</strong></li>
            <li>Model: <strong className="text-slate-100">{result.modelName} · {result.modelVersion}</strong></li>
            {result.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}
          </ul>
        </Detail>
      </div>

      <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-800/70 bg-emerald-950/20 p-3 text-sm leading-6 text-emerald-100"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />The clinician retains final authority. This panel exposes returned provenance; it does not create a diagnosis, treatment plan, or causal claim.</div>
    </section>
  );
}
