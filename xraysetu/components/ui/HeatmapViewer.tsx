'use client';

import { useState } from 'react';
import { Eye, EyeOff, SlidersHorizontal } from 'lucide-react';

interface HeatmapViewerProps {
  originalImageUrl: string;
  heatmapUrl?: string;
  predictionResult?: Record<string, any>;
  className?: string;
}

const HeatmapViewer: React.FC<HeatmapViewerProps> = ({
  originalImageUrl,
  heatmapUrl,
  className = '',
}) => {
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [opacity, setOpacity] = useState(70);
  const [showControls, setShowControls] = useState(false);
  const hasHeatmap = Boolean(heatmapUrl);

  return (
    <div className={`relative rounded-xl overflow-hidden bg-gray-100 dark:bg-gray-900 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={originalImageUrl} alt="Uploaded chest X-ray" className="w-full h-full object-contain" />

      {hasHeatmap && showHeatmap && (
        <div className="absolute inset-0 pointer-events-none">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={heatmapUrl} alt="Model-provided localization" className="w-full h-full object-contain" style={{ opacity: opacity / 100 }} />
        </div>
      )}

      {hasHeatmap && showControls && (
        <div className="absolute bottom-0 left-0 right-0 bg-gray-800/85 text-white p-3">
          <div className="flex items-center justify-between mb-2 text-xs font-medium">
            <span>Localization opacity: {opacity}%</span>
          </div>
          <input type="range" min="0" max="100" value={opacity} onChange={(event) => setOpacity(Number(event.target.value))} className="w-full accent-blue-500" aria-label="Localization opacity" />
        </div>
      )}

      {hasHeatmap ? (
        <div className="absolute top-4 right-4 flex gap-2">
          <button type="button" onClick={() => setShowHeatmap((visible) => !visible)} className="p-2 rounded-full bg-gray-800/70 hover:bg-gray-900 text-white" aria-label={showHeatmap ? 'Hide model localization' : 'Show model localization'}>
            {showHeatmap ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
          <button type="button" onClick={() => setShowControls((visible) => !visible)} className="p-2 rounded-full bg-gray-800/70 hover:bg-gray-900 text-white" aria-label="Show localization controls">
            <SlidersHorizontal className="h-5 w-5" />
          </button>
        </div>
      ) : (
        <div className="absolute inset-x-3 bottom-3 rounded-md bg-gray-900/75 px-3 py-2 text-center text-xs text-white">
          Localization unavailable — no model-provided heatmap was returned.
        </div>
      )}
    </div>
  );
};

export default HeatmapViewer;
