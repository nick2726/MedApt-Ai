import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import ThemeToggle from './ThemeToggle';

describe('ThemeToggle', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  it('toggles between light and dark themes and persists in localStorage', () => {
    render(<ThemeToggle />);

    const toDarkBtn = screen.getByRole('button', { name: /Switch to dark theme/i });
    fireEvent.click(toDarkBtn);

    expect(localStorage.getItem('theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(screen.getByRole('button', { name: /Switch to light theme/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Switch to light theme/i }));
    expect(localStorage.getItem('theme')).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });
});
