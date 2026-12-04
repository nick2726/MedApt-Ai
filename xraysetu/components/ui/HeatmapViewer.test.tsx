import { fireEvent, render, screen } from '@testing-library/react';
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

  it('supports zoom and contrast controls without changing the supplied image', () => {
    render(<HeatmapViewer originalImageUrl="original.png" heatmapUrl="overlay.png" />);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(screen.getByText('125%')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show viewer controls' }));
    const contrast = screen.getByRole('slider', { name: 'Image contrast' });
    fireEvent.change(contrast, { target: { value: '140' } });
    expect(contrast).toHaveValue('140');
  });

  it('exposes model regions as inspectable annotations', () => {
    const onRegionSelect = vi.fn();
    render(
      <HeatmapViewer
        originalImageUrl="original.png"
        regions={[{ x: 0.1, y: 0.2, width: 0.3, height: 0.25, confidence: 0.8 }]}
        onRegionSelect={onRegionSelect}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Inspect model localization region 1' }));
    expect(onRegionSelect).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Model region 1')).toBeInTheDocument();
  });
});
