import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PatientVitalsForm from './PatientVitalsForm';

describe('PatientVitalsForm', () => {
  it('rejects diastolic BP greater than systolic BP', () => {
    const onSubmit = vi.fn();
    render(<PatientVitalsForm onSubmit={onSubmit} isSubmitting={false} />);

    fireEvent.change(screen.getByLabelText('Birthdate'), { target: { value: '1990-01-01' } });
    fireEvent.change(screen.getByLabelText('Gender'), { target: { value: 'female' } });
    fireEvent.change(screen.getByLabelText('Systolic BP (mmHg)'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Diastolic BP (mmHg)'), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Patient Vitals' }));

    expect(screen.getByText('Diastolic BP cannot exceed systolic BP')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('saves valid vitals and displays confirmation', () => {
    const onSubmit = vi.fn();
    render(<PatientVitalsForm onSubmit={onSubmit} isSubmitting={false} />);

    fireEvent.change(screen.getByLabelText('Birthdate'), { target: { value: '1992-05-15' } });
    fireEvent.change(screen.getByLabelText('Gender'), { target: { value: 'male' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Patient Vitals' }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Patient vitals validated and saved/i)).toBeInTheDocument();
  });
});
