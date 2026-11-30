import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AssistancePreferences from './AssistancePreferences';
import { DEFAULT_ASSISTANCE_CONTEXT } from '@/types';

describe('AssistancePreferences', () => {
  it('renders defaults and the presentation-only disclaimer', () => {
    render(<AssistancePreferences value={DEFAULT_ASSISTANCE_CONTEXT} onChange={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Assistance preferences' })).toBeInTheDocument();
    expect(screen.getByText(/do not change the underlying model analysis/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Clinical setting')).toHaveValue('outpatient');
  });

  it('emits a changed context and resets to defaults', () => {
    const onChange = vi.fn();
    render(<AssistancePreferences value={DEFAULT_ASSISTANCE_CONTEXT} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Clinical setting'), { target: { value: 'emergency' } });
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_ASSISTANCE_CONTEXT, clinicalSetting: 'emergency' });
    fireEvent.click(screen.getByRole('button', { name: /reset defaults/i }));
    expect(onChange).toHaveBeenLastCalledWith(DEFAULT_ASSISTANCE_CONTEXT);
  });
});
