import { fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import Home from './page';

vi.mock('@/hooks/useAuth', () => ({
  default: () => ({ isAuthenticatedUser: false }),
}));

describe('Home Landing Page', () => {
  it('renders minimal hero, topic-aligned images, interactive mode preview, capabilities, and workflow steps', () => {
    render(<Home />);

    expect(screen.getByRole('heading', { name: 'Adaptive AI. Better Clinical Collaboration.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Get Started/i })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('link', { name: /Try Interactive Demo/i })).toHaveAttribute('href', '/demo');
    expect(screen.getByRole('link', { name: /Learn More/i })).toHaveAttribute('href', '/about');

    expect(screen.getByTestId('biomedical-backdrop')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByAltText(/Chest radiograph sample with amber-blue Grad-CAM attention overlay/i)).toBeInTheDocument();
    expect(screen.getByAltText(/Minimalist layered clinical interface panels/i)).toBeInTheDocument();
    expect(screen.getByAltText(/Chest radiograph node connected via verified trace lines/i)).toBeInTheDocument();
    expect(screen.getByAltText(/Radiologist reviewing a chest radiograph/i)).toBeInTheDocument();

    expect(screen.getByText('Signal: 0.784')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Teaching' }));
    expect(screen.getByText('Teaching Context')).toBeInTheDocument();
    expect(screen.getByText('Signal: 0.784')).toBeInTheDocument();

    expect(screen.getByText('Adaptive Intelligence')).toBeInTheDocument();
    expect(screen.getByText('Evidence-Grounded AI')).toBeInTheDocument();
    expect(screen.getByText('Human-AI Collaboration')).toBeInTheDocument();

    expect(screen.getByText('Upload a research scan.')).toBeInTheDocument();
    expect(screen.getByText('Explore AI findings and supporting evidence.')).toBeInTheDocument();
    expect(screen.getByText('Review and make an independent decision.')).toBeInTheDocument();
  });

  it('produces identical JSON-LD output across SSR and client renders to avoid hydration mismatches', () => {
    const ssrHtml = renderToString(<Home />);
    const { container } = render(<Home />);
    const clientScript = container.querySelector('script[type="application/ld+json"]')?.innerHTML;
    expect(clientScript).toBeTruthy();
    expect(ssrHtml).toContain(clientScript as string);
  });
});
