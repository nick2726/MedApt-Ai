'use client';

import { useEffect, useState } from 'react';
import { PatientVitals } from '@/types';
import { AlertCircle, Calendar, CheckCircle2, Users } from 'lucide-react';

interface PatientVitalsFormProps {
  onSubmit: (vitals: PatientVitals) => void;
  isSubmitting: boolean;
  initialValues?: PatientVitals | null;
}

const DEFAULT_VITALS: PatientVitals = {
  temperature: 37,
  systolicBP: 120,
  diastolicBP: 80,
  heartRate: 75,
  birthdate: '',
  gender: '',
  hasCough: false,
  hasHeadaches: false,
  canSmellTaste: true,
};

const PatientVitalsForm: React.FC<PatientVitalsFormProps> = ({
  onSubmit,
  isSubmitting,
  initialValues = null,
}) => {
  const [formData, setFormData] = useState<PatientVitals>(initialValues ?? DEFAULT_VITALS);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (initialValues) {
      setFormData(initialValues);
    }
  }, [initialValues]);

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!Number.isFinite(formData.temperature) || formData.temperature < 35 || formData.temperature > 42) {
      newErrors.temperature = 'Temperature should be between 35-42°C';
    }

    if (!Number.isFinite(formData.systolicBP) || formData.systolicBP < 70 || formData.systolicBP > 220) {
      newErrors.systolicBP = 'Systolic BP should be between 70-220 mmHg';
    }

    if (!Number.isFinite(formData.diastolicBP) || formData.diastolicBP < 40 || formData.diastolicBP > 130) {
      newErrors.diastolicBP = 'Diastolic BP should be between 40-130 mmHg';
    } else if (
      Number.isFinite(formData.systolicBP) &&
      formData.diastolicBP > formData.systolicBP
    ) {
      newErrors.diastolicBP = 'Diastolic BP cannot exceed systolic BP';
    }

    if (!Number.isFinite(formData.heartRate) || formData.heartRate < 40 || formData.heartRate > 220) {
      newErrors.heartRate = 'Heart rate should be between 40-220 bpm';
    }

    if (!formData.birthdate) {
      newErrors.birthdate = 'Birthdate is required';
    } else {
      const parts = formData.birthdate.split('-').map(Number);
      const birthdateObj = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date(formData.birthdate);
      const today = new Date();
      if (isNaN(birthdateObj.getTime())) {
        newErrors.birthdate = 'Invalid date format';
      } else if (birthdateObj > today) {
        newErrors.birthdate = 'Birthdate cannot be in the future';
      } else if (birthdateObj.getFullYear() < 1900) {
        newErrors.birthdate = 'Birthdate year must be after 1900';
      }
    }

    if (!formData.gender) {
      newErrors.gender = 'Please select a gender';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    setSavedNotice(false);

    if (errors[name]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }

    if ((e.target as HTMLInputElement).type === 'checkbox') {
      setFormData((prev) => ({
        ...prev,
        [name]: (e.target as HTMLInputElement).checked,
      }));
    } else if (type === 'number') {
      setFormData((prev) => ({
        ...prev,
        [name]: value === '' ? Number.NaN : Number(value),
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        [name]: value,
      }));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (validateForm()) {
      setSavedNotice(true);
      onSubmit(formData);
    }
  };

  const numericValue = (val: number) => (Number.isFinite(val) ? val : '');

  return (
    <form onSubmit={handleSubmit} className="surface-card p-6" noValidate>
      <div className="mb-6">
        <h3 className="mb-3 text-lg font-semibold text-slate-100">Patient Information</h3>
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="birthdate" className="mb-2 block text-sm font-semibold text-slate-200">
              Birthdate
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Calendar className="h-4 w-4 text-slate-400" />
              </div>
              <input
                type="date"
                id="birthdate"
                name="birthdate"
                value={formData.birthdate}
                onChange={handleInputChange}
                className={`field-control pl-10 ${errors.birthdate ? 'border-red-400' : ''}`}
                max={new Date().toISOString().split('T')[0]}
                disabled={isSubmitting}
              />
              {errors.birthdate && (
                <p className="mt-2 flex items-center text-sm text-red-300" role="alert">
                  <AlertCircle className="h-4 w-4 mr-1 shrink-0" />
                  {errors.birthdate}
                </p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="gender" className="mb-2 block text-sm font-semibold text-slate-200">
              Gender
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Users className="h-4 w-4 text-slate-400" />
              </div>
              <select
                id="gender"
                name="gender"
                value={formData.gender}
                onChange={handleInputChange}
                className={`field-control appearance-none pl-10 ${errors.gender ? 'border-red-400' : ''}`}
                disabled={isSubmitting}
              >
                <option value="">Select gender</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
              {errors.gender && (
                <p className="mt-2 flex items-center text-sm text-red-300" role="alert">
                  <AlertCircle className="h-4 w-4 mr-1 shrink-0" />
                  {errors.gender}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="mb-6">
        <h3 className="mb-3 text-lg font-semibold text-slate-100">Numeric Vitals</h3>
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="temperature" className="mb-2 block text-sm font-semibold text-slate-200">
              Temperature (°C)
            </label>
            <input
              type="number"
              id="temperature"
              name="temperature"
              step="0.1"
              value={numericValue(formData.temperature)}
              onChange={handleInputChange}
              className={`field-control ${errors.temperature ? 'border-red-400' : ''}`}
              disabled={isSubmitting}
            />
            {errors.temperature && (
              <p className="mt-2 flex items-center text-sm text-red-300" role="alert">
                <AlertCircle className="h-4 w-4 mr-1 shrink-0" />
                {errors.temperature}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="systolicBP" className="mb-2 block text-sm font-semibold text-slate-200">
                Systolic BP (mmHg)
              </label>
              <input
                type="number"
                id="systolicBP"
                name="systolicBP"
                value={numericValue(formData.systolicBP)}
                onChange={handleInputChange}
                className={`field-control ${errors.systolicBP ? 'border-red-400' : ''}`}
                disabled={isSubmitting}
              />
              {errors.systolicBP && (
                <p className="mt-2 flex items-center text-sm text-red-300" role="alert">
                  <AlertCircle className="h-4 w-4 mr-1 shrink-0" />
                  {errors.systolicBP}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="diastolicBP" className="mb-2 block text-sm font-semibold text-slate-200">
                Diastolic BP (mmHg)
              </label>
              <input
                type="number"
                id="diastolicBP"
                name="diastolicBP"
                value={numericValue(formData.diastolicBP)}
                onChange={handleInputChange}
                className={`field-control ${errors.diastolicBP ? 'border-red-400' : ''}`}
                disabled={isSubmitting}
              />
              {errors.diastolicBP && (
                <p className="mt-2 flex items-center text-sm text-red-300" role="alert">
                  <AlertCircle className="h-4 w-4 mr-1 shrink-0" />
                  {errors.diastolicBP}
                </p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="heartRate" className="mb-2 block text-sm font-semibold text-slate-200">
              Heart Rate (bpm)
            </label>
            <input
              type="number"
              id="heartRate"
              name="heartRate"
              value={numericValue(formData.heartRate)}
              onChange={handleInputChange}
              className={`field-control ${errors.heartRate ? 'border-red-400' : ''}`}
              disabled={isSubmitting}
            />
            {errors.heartRate && (
              <p className="mt-2 flex items-center text-sm text-red-300" role="alert">
                <AlertCircle className="h-4 w-4 mr-1 shrink-0" />
                {errors.heartRate}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="mb-6">
        <h3 className="mb-3 text-lg font-semibold text-slate-100">Symptoms</h3>
        <div className="space-y-3">
          <div className="flex items-center">
            <input
              type="checkbox"
              id="hasCough"
              name="hasCough"
              checked={formData.hasCough}
              onChange={handleInputChange}
              className="h-4 w-4 rounded border-slate-500 bg-slate-800 text-cyan-400 focus:ring-cyan-300"
              disabled={isSubmitting}
            />
            <label htmlFor="hasCough" className="ml-2 text-sm font-medium text-slate-200">
              Has cough
            </label>
          </div>

          <div className="flex items-center">
            <input
              type="checkbox"
              id="hasHeadaches"
              name="hasHeadaches"
              checked={formData.hasHeadaches}
              onChange={handleInputChange}
              className="h-4 w-4 rounded border-slate-500 bg-slate-800 text-cyan-400 focus:ring-cyan-300"
              disabled={isSubmitting}
            />
            <label htmlFor="hasHeadaches" className="ml-2 text-sm font-medium text-slate-200">
              Has headaches
            </label>
          </div>

          <div className="flex items-center">
            <input
              type="checkbox"
              id="canSmellTaste"
              name="canSmellTaste"
              checked={formData.canSmellTaste}
              onChange={handleInputChange}
              className="h-4 w-4 rounded border-slate-500 bg-slate-800 text-cyan-400 focus:ring-cyan-300"
              disabled={isSubmitting}
            />
            <label htmlFor="canSmellTaste" className="ml-2 text-sm font-medium text-slate-200">
              Can smell/taste food
            </label>
          </div>
        </div>
      </div>

      {savedNotice && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-700/70 bg-emerald-950/30 p-3 text-sm text-emerald-200" role="status">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          Patient vitals validated and saved. Continue to the next step.
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          className="primary-action disabled:cursor-not-allowed disabled:opacity-70"
          disabled={isSubmitting}
        >
          {isSubmitting ? 'Processing...' : 'Save Patient Vitals'}
        </button>
      </div>
    </form>
  );
};

export default PatientVitalsForm;
