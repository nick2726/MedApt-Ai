import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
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

  it('switches attribution methods, toggles side-by-side comparison, and renders limitations', () => {
    render(
      <HeatmapViewer
        originalImageUrl="original.png"
        heatmapUrl="data:image/png;base64,gradcam"
        modelLayer="conv2d_4"
        modelVersion="pneumonia_cnn_v1.0"
        sanityCheck={{ passed: true, top10Concentration: 0.33, methodAgreementCosine: 0.85 }}
        limitations={['Attribution maps are coarse saliency indicators, not segmentation masks.']}
        artifacts={{
          grad_cam: { label: 'Grad-CAM', heatmapUrl: 'data:image/png;base64,gradcam' },
          grad_cam_plus: { label: 'Grad-CAM++', heatmapUrl: 'data:image/png;base64,gradcampp' },
          occlusion: { label: 'Occlusion sensitivity', heatmapUrl: 'data:image/png;base64,occlusion' },
        }}
      />,
    );

    expect(screen.getByText('conv2d_4')).toBeInTheDocument();
    expect(screen.getByText('pneumonia_cnn_v1.0')).toBeInTheDocument();
    expect(screen.getByText('Agreement: 85%')).toBeInTheDocument();
    expect(screen.getByText(/coarse saliency indicators/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Grad-CAM++' }));
    expect(screen.getByAltText('Model-provided localization')).toHaveAttribute(
      'src',
      'data:image/png;base64,gradcampp',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Occlusion sensitivity' }));
    expect(screen.getByAltText('Model-provided localization')).toHaveAttribute(
      'src',
      'data:image/png;base64,occlusion',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Side-by-side comparison' }));
    expect(screen.getByAltText('Original chest X-ray')).toBeInTheDocument();
    expect(screen.getByText('Original scan')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Overlay view' }));
    expect(screen.queryByAltText('Original chest X-ray')).not.toBeInTheDocument();
  });

  it('supports brightness, polarity inversion, fit-to-viewport, and keyboard shortcuts', () => {
    render(<HeatmapViewer originalImageUrl="original.png" heatmapUrl="overlay.png" />);

    const invertBtn = screen.getByRole('button', { name: 'Invert radiograph polarity' });
    expect(invertBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(invertBtn);
    expect(invertBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByAltText('Uploaded chest X-ray')).toHaveStyle({ filter: 'brightness(100%) contrast(100%) invert(1)' });

    fireEvent.click(screen.getByRole('button', { name: 'Show viewer controls' }));
    const brightness = screen.getByRole('slider', { name: 'Image brightness' });
    fireEvent.change(brightness, { target: { value: '130' } });
    expect(brightness).toHaveValue('130');

    const viewport = screen.getByRole('application', { name: /Interactive chest X-ray viewer/i });
    fireEvent.keyDown(viewport, { key: '+' });
    expect(screen.getByText('125%')).toBeInTheDocument();
    fireEvent.keyDown(viewport, { key: 'f' });
    expect(screen.getByText('100%')).toBeInTheDocument();
    fireEvent.keyDown(viewport, { key: 'i' });
    expect(invertBtn).toHaveAttribute('aria-pressed', 'false');
  });
});
