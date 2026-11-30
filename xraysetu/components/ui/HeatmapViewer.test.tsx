import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import HeatmapViewer from './HeatmapViewer';

describe('HeatmapViewer', () => {
  it('renders only a supplied model overlay', () => {
    render(<HeatmapViewer originalImageUrl="original.png" heatmapUrl="data:image/png;base64,overlay" />);
    expect(screen.getByAltText('Uploaded chest X-ray')).toBeInTheDocument();
    expect(screen.getByAltText('Model-provided localization')).toBeInTheDocument();
    expect(screen.queryByText(/localization unavailable/i)).not.toBeInTheDocument();
  });

  it('reports unavailable localization without synthesizing an overlay', () => {
    render(<HeatmapViewer originalImageUrl="original.png" />);
    expect(screen.getByText(/localization unavailable/i)).toBeInTheDocument();
    expect(screen.queryByAltText('Model-provided localization')).not.toBeInTheDocument();
    expect(document.querySelector('canvas')).toBeNull();
  });
});
