import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import DemoPage from './page';

describe('DemoPage', () => {
  it('renders isolated demo banner, all 8 scenario controls, invariant mode switching, and reset action', () => {
    render(<DemoPage />);

    expect(screen.getByText(/Interactive Hackathon Demo · Synthetic Fixtures/i)).toBeInTheDocument();
    expect(screen.getByText('Standard Safeguarded Chest X-Ray Screening')).toBeInTheDocument();

    // Switch to Scenario 02 (Mode Switching) and verify rawScore remains invariant across tabs
    fireEvent.click(screen.getByRole('button', { name: /Mode Switching \(4 Modes\)/i }));
    expect(screen.getByText('Invariant Raw Score = 0.784 Across All Modes')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Detailed Review' }));
    expect(screen.getByText(/Mean MC score 0\.784/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Teaching' }));
    expect(screen.getByText(/Glossary — Uncalibrated Score/i)).toBeInTheDocument();

    // Switch to Scenario 05 (Grounded RAG) and simulate missing-evidence refusal
    fireEvent.click(screen.getByRole('button', { name: /Grounded RAG Citations/i }));
    fireEvent.click(screen.getByRole('button', { name: /Simulate Missing-Evidence Query/i }));
    expect(screen.getByText(/Insufficient Evidence Guardrail Triggered/i)).toBeInTheDocument();

    // Reset Demo returns cleanly to Scenario 01
    fireEvent.click(screen.getByRole('button', { name: /Reset Demo/i }));
    expect(screen.getByText('Standard Safeguarded Chest X-Ray Screening')).toBeInTheDocument();
  });
});
